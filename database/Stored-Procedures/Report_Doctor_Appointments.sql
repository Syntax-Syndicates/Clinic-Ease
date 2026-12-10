-- Stored procedure for report.doctor_appointments.
DROP PROCEDURE IF EXISTS clinicease_report_doctor_appointments(integer, date, date);
CREATE OR REPLACE PROCEDURE clinicease_report_doctor_appointments(
    IN p_doctor_id integer,
    IN p_start_date date,
    IN p_end_date date,
    OUT result jsonb
)
LANGUAGE plpgsql
AS $procedure$
BEGIN
    WITH filtered_appointments AS (
        SELECT a.id, a.appointment_date, a.appointment_time, a.status,
               p.first_name AS patient_first_name,
               p.last_name AS patient_last_name,
               EXISTS (
                   SELECT 1
                   FROM medical_records mr
                   WHERE mr.appointment_id = a.id
                     AND mr.patient_id = a.patient_id
                     AND mr.doctor_id = p_doctor_id
                     AND mr.is_deleted = FALSE
               ) AS has_medical_record
        FROM appointments a
        JOIN patients p ON p.id = a.patient_id
        WHERE a.doctor_id = p_doctor_id
          AND a.is_deleted = FALSE
          AND (p_start_date IS NULL OR a.appointment_date >= p_start_date)
          AND (p_end_date IS NULL OR a.appointment_date <= p_end_date)
    ),
    report_totals AS (
        SELECT COUNT(*) AS total,
               COUNT(*) FILTER (WHERE status = 'pending') AS pending,
               COUNT(*) FILTER (WHERE status = 'approved') AS confirmed,
               COUNT(*) FILTER (WHERE status = 'completed') AS completed,
               COUNT(*) FILTER (WHERE status = 'cancelled') AS cancelled,
               COUNT(*) FILTER (WHERE status = 'rejected') AS rejected,
               COUNT(*) FILTER (WHERE has_medical_record) AS consultation_records
        FROM filtered_appointments
    ),
    report_appointments AS (
        SELECT COALESCE(
            jsonb_agg(to_jsonb(row_data) ORDER BY row_data.appointment_date, row_data.appointment_time),
            '[]'::jsonb
        ) AS appointments
        FROM filtered_appointments row_data
    )
    SELECT jsonb_build_object(
        'total', report_totals.total,
        'pending', report_totals.pending,
        'confirmed', report_totals.confirmed,
        'completed', report_totals.completed,
        'cancelled', report_totals.cancelled,
        'rejected', report_totals.rejected,
        'consultationRecords', report_totals.consultation_records,
        'appointments', report_appointments.appointments
    )
    INTO result
    FROM report_totals
    CROSS JOIN report_appointments;
END;
$procedure$;
