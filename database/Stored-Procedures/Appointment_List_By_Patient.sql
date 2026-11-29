-- Stored procedure for appointment.list_by_patient.
DROP PROCEDURE IF EXISTS clinicease_appointment_list_by_patient(jsonb);
CREATE OR REPLACE PROCEDURE clinicease_appointment_list_by_patient(
    IN p_patient_id integer,
    OUT result jsonb
)
LANGUAGE plpgsql
AS $procedure$
DECLARE
    p_payload jsonb;
BEGIN
    PERFORM fn_expire_old_patient_queue_entries();

    p_payload := jsonb_build_object(
        'patient_id', p_patient_id
    );
    SELECT COALESCE(jsonb_agg(to_jsonb(row_data) ORDER BY row_data.appointment_date DESC, row_data.appointment_time), '[]'::jsonb)
    INTO result FROM (
        SELECT a.*, p.first_name AS patient_first_name, p.last_name AS patient_last_name,
               p.email AS patient_email, p.contact_number AS patient_contact_number,
               d.first_name AS doctor_first_name, d.last_name AS doctor_last_name,
               d.specialization, d.email AS doctor_email, d.contact_number AS doctor_contact_number,
               q.queue_number, q.status AS queue_status,
               EXISTS (
                   SELECT 1 FROM medical_records mr
                    WHERE mr.appointment_id = a.id
               ) AS has_medical_record
        FROM appointments a
        LEFT JOIN patient_queue_entries q ON q.appointment_id = a.id
        JOIN patients p ON a.patient_id = p.id
        JOIN doctors d ON a.doctor_id = d.id
        WHERE a.patient_id = (p_payload->>'patient_id')::integer AND a.is_deleted = FALSE
    ) row_data;
END;
$procedure$;
