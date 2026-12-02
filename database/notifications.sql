BEGIN;

CREATE TABLE IF NOT EXISTS clinicease_notifications (
    id BIGSERIAL PRIMARY KEY,
    patient_id INTEGER NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
    appointment_id INTEGER NOT NULL REFERENCES appointments(id) ON DELETE CASCADE,
    event_type TEXT NOT NULL
        CHECK (event_type IN ('approved', 'rejected', 'cancelled', 'reminder')),
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    doctor_name TEXT NOT NULL,
    appointment_date DATE NOT NULL,
    appointment_time TIME NOT NULL,
    appointment_status TEXT NOT NULL,
    is_read BOOLEAN NOT NULL DEFAULT FALSE,
    read_at TIMESTAMPTZ,
    is_visible BOOLEAN NOT NULL DEFAULT TRUE,
    email_status TEXT NOT NULL DEFAULT 'pending'
        CHECK (email_status IN ('pending', 'sending', 'sent', 'failed', 'skipped')),
    email_error TEXT,
    email_claimed_at TIMESTAMPTZ,
    email_sent_at TIMESTAMPTZ,
    scheduled_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_clinicease_notifications_appointment_event
        UNIQUE (appointment_id, event_type)
);

CREATE INDEX IF NOT EXISTS idx_clinicease_notifications_patient_history
    ON clinicease_notifications (patient_id, created_at DESC)
    WHERE is_visible = TRUE;
CREATE INDEX IF NOT EXISTS idx_clinicease_notifications_email_queue
    ON clinicease_notifications (scheduled_at, id)
    WHERE email_status = 'pending';

CREATE TABLE IF NOT EXISTS clinicease_appointment_reminders (
    id BIGSERIAL PRIMARY KEY,
    appointment_id INTEGER NOT NULL UNIQUE
        REFERENCES appointments(id) ON DELETE CASCADE,
    scheduled_at TIMESTAMPTZ NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'enqueued', 'cancelled')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_clinicease_appointment_reminders_due
    ON clinicease_appointment_reminders (scheduled_at, id)
    WHERE status = 'pending';

CREATE OR REPLACE FUNCTION clinicease_sync_appointment_notifications()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $function$
DECLARE
    v_event_type TEXT;
    v_title TEXT;
    v_message TEXT;
    v_doctor_name TEXT;
    v_scheduled_at TIMESTAMPTZ;
BEGIN
    SELECT 'Dr. ' || d.first_name || ' ' || d.last_name
      INTO v_doctor_name
      FROM doctors d
     WHERE d.id = NEW.doctor_id;
    v_doctor_name := COALESCE(v_doctor_name, 'your doctor');

    IF TG_OP = 'UPDATE' AND NEW.patient_id IS NOT NULL
       AND OLD.status IS DISTINCT FROM NEW.status
       AND NEW.status IN ('approved', 'rejected', 'cancelled') THEN
        v_event_type := NEW.status;
        v_title := CASE NEW.status
            WHEN 'approved' THEN 'Appointment approved'
            WHEN 'rejected' THEN 'Appointment rejected'
            ELSE 'Appointment cancelled'
        END;
        v_message := FORMAT(
            'Your appointment with %s on %s at %s was %s%s.',
            v_doctor_name,
            TO_CHAR(NEW.appointment_date, 'FMMonth FMDD, YYYY'),
            TO_CHAR(NEW.appointment_time, 'FMHH12:MI AM'),
            NEW.status,
            CASE
                WHEN NEW.status = 'rejected' AND NULLIF(BTRIM(NEW.rejection_reason), '') IS NOT NULL
                    THEN ': ' || BTRIM(NEW.rejection_reason)
                ELSE ''
            END
        );

        INSERT INTO clinicease_notifications (
            patient_id, appointment_id, event_type, title, message, doctor_name,
            appointment_date, appointment_time, appointment_status
        )
        VALUES (
            NEW.patient_id, NEW.id, v_event_type, v_title, v_message, v_doctor_name,
            NEW.appointment_date, NEW.appointment_time, NEW.status
        )
        ON CONFLICT (appointment_id, event_type) DO NOTHING;
    END IF;

    IF NEW.status = 'approved' AND NEW.is_deleted = FALSE AND NEW.patient_id IS NOT NULL THEN
        v_scheduled_at := (
            (NEW.appointment_date + NEW.appointment_time)
            AT TIME ZONE CURRENT_SETTING('TIMEZONE')
        ) - INTERVAL '24 hours';

        IF v_scheduled_at >= CURRENT_TIMESTAMP THEN
            INSERT INTO clinicease_appointment_reminders (appointment_id, scheduled_at)
            VALUES (NEW.id, v_scheduled_at)
            ON CONFLICT (appointment_id) DO UPDATE
                SET scheduled_at = EXCLUDED.scheduled_at
                WHERE clinicease_appointment_reminders.status = 'pending';
        ELSE
            UPDATE clinicease_appointment_reminders
               SET status = 'cancelled'
             WHERE appointment_id = NEW.id
               AND status = 'pending';
        END IF;
    ELSE
        UPDATE clinicease_appointment_reminders
           SET status = 'cancelled'
         WHERE appointment_id = NEW.id
           AND status = 'pending';

        UPDATE clinicease_notifications
           SET is_visible = FALSE,
               email_status = CASE WHEN email_status = 'pending' THEN 'skipped' ELSE email_status END
         WHERE appointment_id = NEW.id
           AND event_type = 'reminder'
           AND email_status IN ('pending', 'sending');
    END IF;

    RETURN NEW;
EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'ClinicEase notification synchronization failed for appointment %: %',
        NEW.id, SQLERRM;
    RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_clinicease_sync_appointment_notifications ON appointments;
CREATE TRIGGER trg_clinicease_sync_appointment_notifications
AFTER UPDATE OF status, appointment_date, appointment_time, is_deleted ON appointments
FOR EACH ROW
EXECUTE FUNCTION clinicease_sync_appointment_notifications();

INSERT INTO clinicease_appointment_reminders (appointment_id, scheduled_at)
SELECT a.id,
       ((a.appointment_date + a.appointment_time) AT TIME ZONE CURRENT_SETTING('TIMEZONE'))
           - INTERVAL '24 hours'
  FROM appointments a
 WHERE a.status = 'approved'
   AND a.is_deleted = FALSE
   AND ((a.appointment_date + a.appointment_time) AT TIME ZONE CURRENT_SETTING('TIMEZONE'))
       >= CURRENT_TIMESTAMP + INTERVAL '24 hours'
ON CONFLICT (appointment_id) DO NOTHING;

COMMIT;
