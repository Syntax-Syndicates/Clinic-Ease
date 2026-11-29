-- Stored procedure for appointment.update.
DROP PROCEDURE IF EXISTS clinicease_appointment_update(
    integer, integer, integer, date, time, text, text, text
);
CREATE OR REPLACE PROCEDURE clinicease_appointment_update(
    IN p_id integer,
    IN p_patient_id integer,
    IN p_doctor_id integer,
    IN p_appointment_date date,
    IN p_appointment_time time,
    IN p_status text,
    IN p_notes text,
    IN p_rejection_reason text,
    IN p_actor_user_id integer,
    OUT result jsonb
)
LANGUAGE plpgsql
AS $procedure$
DECLARE
    v_doctor_id integer;
    v_appointment_duration integer;
    v_current_status text;
    v_current_doctor_id integer;
    v_current_appointment_date date;
    v_current_appointment_time time;
    p_payload jsonb;
BEGIN
    p_payload := jsonb_build_object(
        'id', p_id,
        'patient_id', p_patient_id,
        'doctor_id', p_doctor_id,
        'appointment_date', p_appointment_date,
        'appointment_time', p_appointment_time,
        'status', p_status,
        'notes', p_notes,
        'rejection_reason', p_rejection_reason
    );
    PERFORM set_config('clinicease.actor_user_id', p_actor_user_id::TEXT, TRUE);
    v_doctor_id := (p_payload->>'doctor_id')::integer;
    PERFORM pg_advisory_xact_lock(v_doctor_id, 0);
    PERFORM pg_advisory_xact_lock(v_doctor_id, hashtext(p_payload->>'appointment_date'));
    SELECT appointment_duration_minutes, status, doctor_id, appointment_date, appointment_time
      INTO v_appointment_duration, v_current_status, v_current_doctor_id,
           v_current_appointment_date, v_current_appointment_time
      FROM appointments
    WHERE id = (p_payload->>'id')::integer AND is_deleted = FALSE FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Appointment not found.' USING ERRCODE = 'P0002';
    END IF;
    IF NOT fn_validate_appointment_status(v_current_status, p_payload->>'status') THEN
        RAISE EXCEPTION 'That appointment status change is not allowed.'
            USING ERRCODE = 'P0001', DETAIL = 'INVALID_STATUS_TRANSITION';
    END IF;
    IF v_current_status <> 'pending'
       AND p_payload->>'status' <> 'approved'
       AND (
           v_current_doctor_id IS DISTINCT FROM v_doctor_id
           OR v_current_appointment_date IS DISTINCT FROM (p_payload->>'appointment_date')::date
           OR v_current_appointment_time IS DISTINCT FROM (p_payload->>'appointment_time')::time
       ) THEN
        RAISE EXCEPTION 'Only pending or approved appointments can be rescheduled.'
           USING ERRCODE = 'P0001', DETAIL = 'INVALID_RESCHEDULE';
    END IF;
    IF p_payload->>'status' NOT IN ('cancelled', 'rejected', 'completed') THEN
        PERFORM 1 FROM doctors
        WHERE id = v_doctor_id AND is_deleted = FALSE AND is_active = TRUE;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'Doctor not found or is not accepting appointments.'
                USING ERRCODE = 'P0001', DETAIL = 'DOCTOR_UNAVAILABLE';
        END IF;
        IF NOT fn_doctor_schedule_allows_appointment(
            v_doctor_id,
            (p_payload->>'appointment_date')::date,
            (p_payload->>'appointment_time')::time
        ) THEN
            RAISE EXCEPTION 'The selected time is outside the doctor''s availability.'
                USING ERRCODE = 'P0001', DETAIL = 'SLOT_UNAVAILABLE';
        END IF;
        IF EXISTS (
            SELECT 1 FROM appointments a
            WHERE a.doctor_id = v_doctor_id
              AND a.appointment_date = (p_payload->>'appointment_date')::date
              AND a.id <> (p_payload->>'id')::integer
              AND a.is_deleted = FALSE AND a.status NOT IN ('cancelled', 'rejected')
              AND (a.appointment_date + a.appointment_time)
                  < ((p_payload->>'appointment_date')::date + (p_payload->>'appointment_time')::time + make_interval(mins => v_appointment_duration))
              AND (a.appointment_date + a.appointment_time + make_interval(mins => a.appointment_duration_minutes))
                  > ((p_payload->>'appointment_date')::date + (p_payload->>'appointment_time')::time)
        ) THEN
            RAISE EXCEPTION 'The selected appointment slot is no longer available.'
                USING ERRCODE = 'P0001', DETAIL = 'SLOT_UNAVAILABLE';
        END IF;
    END IF;
    UPDATE appointments SET
        patient_id = (p_payload->>'patient_id')::integer,
        doctor_id = v_doctor_id,
        appointment_date = (p_payload->>'appointment_date')::date,
        appointment_time = (p_payload->>'appointment_time')::time,
        status = p_payload->>'status',
        notes = p_payload->>'notes',
        rejection_reason = p_payload->>'rejection_reason'
    WHERE id = (p_payload->>'id')::integer;
    result := to_jsonb(TRUE);
END;
$procedure$;
