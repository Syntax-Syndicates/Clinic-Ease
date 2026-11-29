-- Stored procedure for queue.get_patient_queue.
DROP PROCEDURE IF EXISTS clinicease_queue_get_patient(integer);
CREATE OR REPLACE PROCEDURE clinicease_queue_get_patient(
    IN p_patient_id integer,
    OUT result jsonb
)
LANGUAGE plpgsql
AS $procedure$
BEGIN
    PERFORM fn_expire_old_patient_queue_entries();

    SELECT COALESCE(jsonb_agg(to_jsonb(row_data) ORDER BY row_data.appointment_date, row_data.queue_number), '[]'::jsonb)
      INTO result
      FROM (
          SELECT a.id, a.doctor_id, a.appointment_date, a.appointment_time,
                 a.status AS appointment_status, q.queue_number, q.status AS queue_status,
                 a.is_walk_in,
                 d.first_name AS doctor_first_name, d.last_name AS doctor_last_name,
                 d.specialization,
                 (
                     SELECT serving.queue_number
                       FROM patient_queue_entries serving
                       JOIN appointments serving_appointment
                         ON serving_appointment.id = serving.appointment_id
                      WHERE serving.doctor_id = q.doctor_id
                        AND serving.queue_date = q.queue_date
                        AND serving.status = 'serving'
                        AND serving_appointment.status = 'approved'
                        AND serving_appointment.is_deleted = FALSE
                      LIMIT 1
                 ) AS current_serving_number,
                 CASE WHEN q.status = 'waiting' THEN (
                     SELECT COUNT(*)::INTEGER
                       FROM patient_queue_entries ahead
                       JOIN appointments ahead_appointment
                         ON ahead_appointment.id = ahead.appointment_id
                      WHERE ahead.doctor_id = q.doctor_id
                        AND ahead.queue_date = q.queue_date
                        AND ahead.status = 'waiting'
                        AND ahead.queue_number < q.queue_number
                        AND ahead_appointment.status = 'approved'
                        AND ahead_appointment.is_deleted = FALSE
                 ) ELSE 0 END AS patients_waiting_ahead
            FROM appointments a
            JOIN patient_queue_entries q ON q.appointment_id = a.id
            JOIN doctors d ON d.id = a.doctor_id
           WHERE a.patient_id = p_patient_id
             AND a.status IN ('approved', 'completed', 'cancelled')
             AND a.is_deleted = FALSE
      ) row_data;
END;
$procedure$;
