CREATE OR REPLACE PROCEDURE clinicease_notification_list(
    IN p_patient_id INTEGER,
    OUT result JSONB
)
LANGUAGE plpgsql
AS $procedure$
BEGIN
    SELECT JSONB_BUILD_OBJECT(
        'notifications', COALESCE((
            SELECT JSONB_AGG(
                JSONB_BUILD_OBJECT(
                    'id', n.id,
                    'event_type', n.event_type,
                    'title', n.title,
                    'message', n.message,
                    'doctor_name', n.doctor_name,
                    'appointment_date', n.appointment_date,
                    'appointment_time', n.appointment_time,
                    'appointment_status', n.appointment_status,
                    'is_read', n.is_read,
                    'created_at', n.created_at
                )
                ORDER BY n.created_at DESC, n.id DESC
            )
            FROM clinicease_notifications n
            WHERE n.patient_id = p_patient_id
              AND n.is_visible = TRUE
        ), '[]'::JSONB),
        'unread_count', (
            SELECT COUNT(*)
            FROM clinicease_notifications n
            WHERE n.patient_id = p_patient_id
              AND n.is_visible = TRUE
              AND n.is_read = FALSE
        )
    )
    INTO result;
END;
$procedure$;

CREATE OR REPLACE PROCEDURE clinicease_notification_mark_read(
    IN p_notification_id BIGINT,
    IN p_patient_id INTEGER,
    OUT result JSONB
)
LANGUAGE plpgsql
AS $procedure$
DECLARE
    v_updated BOOLEAN;
BEGIN
    UPDATE clinicease_notifications
       SET is_read = TRUE,
           read_at = CURRENT_TIMESTAMP
     WHERE id = p_notification_id
       AND patient_id = p_patient_id
       AND is_visible = TRUE
       AND is_read = FALSE
    RETURNING TRUE INTO v_updated;

    result := TO_JSONB(COALESCE(v_updated, FALSE));
END;
$procedure$;

CREATE OR REPLACE PROCEDURE clinicease_notifications_enqueue_due_reminders(
    OUT result JSONB
)
LANGUAGE plpgsql
AS $procedure$
DECLARE
    v_reminder RECORD;
    v_count INTEGER := 0;
BEGIN
    FOR v_reminder IN
        SELECT r.id AS reminder_id,
               a.id AS appointment_id,
               a.patient_id,
               a.appointment_date,
               a.appointment_time,
               a.status,
               'Dr. ' || d.first_name || ' ' || d.last_name AS doctor_name
          FROM clinicease_appointment_reminders r
          JOIN appointments a ON a.id = r.appointment_id
          JOIN doctors d ON d.id = a.doctor_id
         WHERE r.status = 'pending'
           AND r.scheduled_at <= CURRENT_TIMESTAMP
           AND a.status = 'approved'
           AND a.is_deleted = FALSE
         ORDER BY r.scheduled_at, r.id
         FOR UPDATE OF a SKIP LOCKED
    LOOP
        INSERT INTO clinicease_notifications (
            patient_id, appointment_id, event_type, title, message, doctor_name,
            appointment_date, appointment_time, appointment_status, scheduled_at
        )
        VALUES (
            v_reminder.patient_id,
            v_reminder.appointment_id,
            'reminder',
            'Appointment reminder',
            FORMAT(
                'Your appointment with %s is scheduled for %s at %s.',
                v_reminder.doctor_name,
                TO_CHAR(v_reminder.appointment_date, 'FMMonth FMDD, YYYY'),
                TO_CHAR(v_reminder.appointment_time, 'FMHH12:MI AM')
            ),
            v_reminder.doctor_name,
            v_reminder.appointment_date,
            v_reminder.appointment_time,
            v_reminder.status,
            CURRENT_TIMESTAMP
        )
        ON CONFLICT (appointment_id, event_type) DO NOTHING;

        UPDATE clinicease_appointment_reminders
           SET status = 'enqueued'
         WHERE id = v_reminder.reminder_id
           AND status = 'pending';
        v_count := v_count + 1;
    END LOOP;

    result := JSONB_BUILD_OBJECT('enqueued', v_count);
END;
$procedure$;

CREATE OR REPLACE PROCEDURE clinicease_notification_claim_email(
    OUT result JSONB
)
LANGUAGE plpgsql
AS $procedure$
DECLARE
    v_notification RECORD;
BEGIN
    UPDATE clinicease_notifications
       SET email_status = 'failed',
           email_error = 'Email worker stopped before completing the previous delivery attempt.',
           email_claimed_at = NULL
     WHERE email_status = 'sending'
       AND email_claimed_at < CURRENT_TIMESTAMP - INTERVAL '15 minutes';

    SELECT n.id,
           n.event_type,
           n.title,
           n.message,
           n.doctor_name,
           n.appointment_date,
           n.appointment_time,
           n.appointment_status,
           p.email
      INTO v_notification
      FROM clinicease_notifications n
      JOIN patients p ON p.id = n.patient_id
      JOIN appointments a ON a.id = n.appointment_id
     WHERE n.email_status = 'pending'
       AND n.is_visible = TRUE
       AND n.scheduled_at <= CURRENT_TIMESTAMP
       AND p.is_deleted = FALSE
       AND a.is_deleted = FALSE
       AND (n.event_type <> 'reminder' OR a.status = 'approved')
     ORDER BY n.scheduled_at, n.id
     LIMIT 1
     FOR UPDATE OF n, a SKIP LOCKED;

    IF NOT FOUND THEN
        result := NULL;
        RETURN;
    END IF;

    IF NULLIF(BTRIM(v_notification.email), '') IS NULL THEN
        UPDATE clinicease_notifications
           SET email_status = 'skipped',
               email_error = 'Patient does not have a registered email address.'
         WHERE id = v_notification.id;
        result := NULL;
        RETURN;
    END IF;

    UPDATE clinicease_notifications
       SET email_status = 'sending',
           email_claimed_at = CURRENT_TIMESTAMP,
           email_error = NULL
     WHERE id = v_notification.id;

    result := JSONB_BUILD_OBJECT(
        'id', v_notification.id,
        'event_type', v_notification.event_type,
        'title', v_notification.title,
        'message', v_notification.message,
        'doctor_name', v_notification.doctor_name,
        'appointment_date', v_notification.appointment_date,
        'appointment_time', v_notification.appointment_time,
        'appointment_status', v_notification.appointment_status,
        'email', v_notification.email
    );
END;
$procedure$;

CREATE OR REPLACE PROCEDURE clinicease_notification_finish_email(
    IN p_notification_id BIGINT,
    IN p_status TEXT,
    IN p_error TEXT,
    OUT result JSONB
)
LANGUAGE plpgsql
AS $procedure$
DECLARE
    v_updated BOOLEAN;
BEGIN
    IF p_status NOT IN ('sent', 'failed') THEN
        RAISE EXCEPTION 'Email status must be sent or failed.';
    END IF;

    UPDATE clinicease_notifications
       SET email_status = p_status,
           email_error = CASE
               WHEN p_status = 'failed' THEN LEFT(COALESCE(p_error, 'Unknown email delivery failure.'), 1000)
               ELSE NULL
           END,
           email_claimed_at = NULL,
           email_sent_at = CASE WHEN p_status = 'sent' THEN CURRENT_TIMESTAMP ELSE NULL END
     WHERE id = p_notification_id
       AND email_status = 'sending'
    RETURNING TRUE INTO v_updated;

    result := TO_JSONB(COALESCE(v_updated, FALSE));
END;
$procedure$;
