-- Stored procedure for queue.update_status.
DROP PROCEDURE IF EXISTS clinicease_queue_update_status(integer, integer, text);
CREATE OR REPLACE PROCEDURE clinicease_queue_update_status(
    IN p_appointment_id integer,
    IN p_doctor_id integer,
    IN p_queue_status text,
    IN p_actor_user_id integer,
    OUT result jsonb
)
LANGUAGE plpgsql
AS $procedure$
DECLARE
    v_doctor_id integer;
    v_queue_date date;
    v_appointment_status text;
    v_queue_status text;
BEGIN
    PERFORM fn_expire_old_patient_queue_entries();

    SELECT status INTO v_appointment_status
      FROM appointments
     WHERE id = p_appointment_id
       AND is_deleted = FALSE
     FOR UPDATE;

    IF NOT FOUND THEN
        result := to_jsonb('not_found'::text);
        RETURN;
    END IF;

    SELECT doctor_id, queue_date, status
      INTO v_doctor_id, v_queue_date, v_queue_status
      FROM patient_queue_entries
     WHERE appointment_id = p_appointment_id
     FOR UPDATE;

    IF NOT FOUND THEN
        result := to_jsonb('not_found'::text);
        RETURN;
    END IF;

    IF v_doctor_id IS DISTINCT FROM p_doctor_id THEN
        result := to_jsonb('forbidden'::text);
        RETURN;
    END IF;

    IF v_appointment_status IS NULL OR v_appointment_status NOT IN ('approved', 'completed') THEN
        result := to_jsonb('not_in_queue'::text);
        RETURN;
    END IF;

    IF v_queue_date <> CURRENT_DATE THEN
        result := to_jsonb('not_today'::text);
        RETURN;
    END IF;

    IF p_queue_status IS NULL OR p_queue_status NOT IN ('waiting', 'serving', 'completed', 'skipped', 'cancelled') THEN
        result := to_jsonb('invalid_status'::text);
        RETURN;
    END IF;

    IF v_queue_status IS NOT DISTINCT FROM p_queue_status THEN
        result := to_jsonb('updated'::text);
        RETURN;
    END IF;

    IF NOT (
        (v_queue_status = 'waiting' AND p_queue_status IN ('serving', 'skipped', 'cancelled'))
        OR (v_queue_status = 'serving' AND p_queue_status IN ('completed', 'skipped', 'cancelled'))
        OR (v_queue_status = 'skipped' AND p_queue_status IN ('waiting', 'cancelled'))
    ) THEN
        result := to_jsonb('invalid_transition'::text);
        RETURN;
    END IF;

    PERFORM set_config('clinicease.actor_user_id', p_actor_user_id::TEXT, TRUE);

    UPDATE patient_queue_entries
       SET status = p_queue_status,
           updated_at = clock_timestamp()
     WHERE appointment_id = p_appointment_id;

    IF p_queue_status IN ('completed', 'cancelled') THEN
        UPDATE appointments
           SET status = CASE WHEN p_queue_status = 'completed' THEN 'completed' ELSE 'cancelled' END
         WHERE id = p_appointment_id
           AND status = 'approved';
    END IF;

    result := to_jsonb('updated'::text);
END;
$procedure$;
