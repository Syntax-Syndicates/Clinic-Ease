-- Stored procedure for queue.register_walk_in.
DROP PROCEDURE IF EXISTS clinicease_queue_register_walk_in(integer, integer);
CREATE OR REPLACE PROCEDURE clinicease_queue_register_walk_in(
    IN p_patient_id integer,
    IN p_doctor_id integer,
    IN p_actor_user_id integer,
    OUT result jsonb
)
LANGUAGE plpgsql
AS $procedure$
DECLARE
    v_appointment_id integer;
    v_duration integer;
    v_schedule_configured boolean;
BEGIN
    PERFORM set_config('clinicease.actor_user_id', p_actor_user_id::TEXT, TRUE);

    PERFORM 1 FROM patients
     WHERE id = p_patient_id AND is_deleted = FALSE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Patient not found.'
            USING ERRCODE = 'P0002', DETAIL = 'PATIENT_NOT_FOUND';
    END IF;

    SELECT appointment_duration_minutes, schedule_configured
      INTO v_duration, v_schedule_configured
      FROM doctors
     WHERE id = p_doctor_id AND is_deleted = FALSE AND is_active = TRUE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Doctor not found or is not accepting appointments.'
            USING ERRCODE = 'P0001', DETAIL = 'DOCTOR_UNAVAILABLE';
    END IF;

    IF v_schedule_configured AND (
        EXISTS (
            SELECT 1 FROM doctor_unavailability
             WHERE doctor_id = p_doctor_id AND unavailable_date = CURRENT_DATE
        )
        OR NOT EXISTS (
            SELECT 1 FROM doctor_schedules s
             WHERE s.doctor_id = p_doctor_id
               AND s.weekday = EXTRACT(DOW FROM CURRENT_DATE)::INTEGER
               AND LOCALTIME >= s.start_time
               AND LOCALTIME < s.end_time
               AND EXTRACT(EPOCH FROM (s.end_time - LOCALTIME)) >= v_duration * 60
        )
    ) THEN
        RAISE EXCEPTION 'Doctor is not scheduled to accept walk-ins at this time.'
            USING ERRCODE = 'P0001', DETAIL = 'DOCTOR_OUTSIDE_SCHEDULE';
    END IF;

    INSERT INTO appointments (
        patient_id, doctor_id, appointment_date, appointment_time,
        appointment_duration_minutes, status, notes, is_walk_in
    )
    VALUES (
        p_patient_id, p_doctor_id, CURRENT_DATE, LOCALTIME,
        v_duration, 'approved', 'Walk-in', TRUE
    )
    RETURNING id INTO v_appointment_id;

    SELECT jsonb_build_object(
        'id', a.id,
        'patient_id', a.patient_id,
        'doctor_id', a.doctor_id,
        'appointment_date', a.appointment_date,
        'appointment_time', a.appointment_time,
        'queue_number', q.queue_number,
        'queue_status', q.status,
        'is_walk_in', a.is_walk_in,
        'patient_first_name', p.first_name,
        'patient_last_name', p.last_name
    )
      INTO result
      FROM appointments a
      JOIN patient_queue_entries q ON q.appointment_id = a.id
      JOIN patients p ON p.id = a.patient_id
     WHERE a.id = v_appointment_id;
END;
$procedure$;
