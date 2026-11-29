-- Apply after appointment and doctor-schedule migrations. Queue numbers are
-- allocated clinic-wide per date in approval/registration order.
BEGIN;

ALTER TABLE appointments
    ADD COLUMN IF NOT EXISTS is_walk_in BOOLEAN NOT NULL DEFAULT FALSE;

DROP TRIGGER IF EXISTS appointments_normalize_queue ON appointments;
DROP TRIGGER IF EXISTS appointments_enqueue_approved ON appointments;
DROP FUNCTION IF EXISTS fn_normalize_appointment_queue();
DROP FUNCTION IF EXISTS fn_enqueue_approved_appointment();
DROP FUNCTION IF EXISTS fn_assign_appointment_queue_number(INTEGER);

CREATE TABLE IF NOT EXISTS patient_queue_entries (
    id BIGSERIAL PRIMARY KEY,
    appointment_id INTEGER NOT NULL UNIQUE
        REFERENCES appointments(id) ON DELETE CASCADE,
    doctor_id INTEGER NOT NULL
        REFERENCES doctors(id) ON DELETE CASCADE,
    queue_date DATE NOT NULL,
    queue_number INTEGER NOT NULL CHECK (queue_number > 0),
    status VARCHAR(20) NOT NULL
        CHECK (status IN ('waiting', 'serving', 'completed', 'skipped', 'cancelled')),
    assigned_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE TABLE IF NOT EXISTS patient_queue_daily_counters (
    queue_date DATE PRIMARY KEY,
    last_number INTEGER NOT NULL CHECK (last_number >= 0)
);

CREATE TABLE IF NOT EXISTS patient_queue_history (
    id BIGSERIAL PRIMARY KEY,
    queue_entry_id BIGINT NOT NULL
        REFERENCES patient_queue_entries(id) ON DELETE CASCADE,
    event_type VARCHAR(20) NOT NULL
        CHECK (event_type IN ('enqueued', 'status_changed', 'reassigned', 'expired')),
    old_status VARCHAR(20),
    new_status VARCHAR(20) NOT NULL,
    old_doctor_id INTEGER,
    new_doctor_id INTEGER NOT NULL,
    old_queue_date DATE,
    new_queue_date DATE NOT NULL,
    old_queue_number INTEGER,
    new_queue_number INTEGER NOT NULL,
    changed_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    changed_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_patient_queue_entries_doctor_date_number
    ON patient_queue_entries (doctor_id, queue_date, queue_number);

CREATE UNIQUE INDEX IF NOT EXISTS uq_patient_queue_number_per_date
    ON patient_queue_entries (queue_date, queue_number);

CREATE UNIQUE INDEX IF NOT EXISTS uq_patient_queue_serving_per_doctor_day
    ON patient_queue_entries (doctor_id, queue_date)
    WHERE status = 'serving';

CREATE INDEX IF NOT EXISTS idx_patient_queue_history_entry_changed
    ON patient_queue_history (queue_entry_id, changed_at DESC);

DO $migration$
BEGIN
    IF (
        SELECT COUNT(*)
          FROM information_schema.columns
         WHERE table_schema = 'public'
           AND table_name = 'appointments'
           AND column_name IN ('queue_number', 'queue_status', 'is_walk_in')
    ) = 3 THEN
        EXECUTE $copy$
            INSERT INTO patient_queue_entries (
                appointment_id, doctor_id, queue_date, queue_number, status, assigned_at
            )
            SELECT a.id, a.doctor_id, a.appointment_date, a.queue_number,
                   CASE
                       WHEN a.status = 'completed' THEN 'completed'
                       WHEN a.status = 'cancelled' THEN 'cancelled'
                       WHEN a.queue_status IN ('waiting', 'serving', 'completed', 'skipped', 'cancelled')
                           THEN a.queue_status
                       ELSE 'waiting'
                   END,
                   COALESCE(a.created_at, CURRENT_TIMESTAMP)
              FROM appointments a
             WHERE a.queue_number IS NOT NULL
               AND a.doctor_id IS NOT NULL
               AND a.is_deleted = FALSE
               AND a.status IN ('approved', 'completed', 'cancelled')
            ON CONFLICT (appointment_id) DO NOTHING
        $copy$;
    END IF;
END;
$migration$;

INSERT INTO patient_queue_daily_counters (queue_date, last_number)
SELECT queue_date, MAX(queue_number)
  FROM patient_queue_entries
 GROUP BY queue_date
ON CONFLICT (queue_date) DO UPDATE
    SET last_number = GREATEST(
        patient_queue_daily_counters.last_number,
        EXCLUDED.last_number
    );

INSERT INTO patient_queue_history (
    queue_entry_id, event_type, new_status, new_doctor_id,
    new_queue_date, new_queue_number
)
SELECT q.id, 'enqueued', q.status, q.doctor_id, q.queue_date, q.queue_number
  FROM patient_queue_entries q
 WHERE NOT EXISTS (
    SELECT 1
      FROM patient_queue_history h
     WHERE h.queue_entry_id = q.id
       AND h.event_type = 'enqueued'
);

DROP INDEX IF EXISTS uq_appointments_queue_number;
DROP INDEX IF EXISTS uq_appointments_serving_queue_per_doctor_day;
ALTER TABLE appointments DROP CONSTRAINT IF EXISTS appointments_queue_number_check;
ALTER TABLE appointments DROP CONSTRAINT IF EXISTS appointments_queue_status_check;
ALTER TABLE appointments DROP CONSTRAINT IF EXISTS appointments_queue_assignment_check;
ALTER TABLE appointments
    DROP COLUMN IF EXISTS queue_number,
    DROP COLUMN IF EXISTS queue_status;

CREATE OR REPLACE FUNCTION fn_next_patient_queue_number(p_queue_date DATE)
RETURNS INTEGER
LANGUAGE plpgsql
AS $$
DECLARE
    v_queue_number INTEGER;
BEGIN
    INSERT INTO patient_queue_daily_counters (queue_date, last_number)
    VALUES (p_queue_date, 1)
    ON CONFLICT (queue_date) DO UPDATE
        SET last_number = patient_queue_daily_counters.last_number + 1
    RETURNING last_number INTO v_queue_number;

    RETURN v_queue_number;
END;
$$;

CREATE OR REPLACE FUNCTION fn_record_patient_queue_history()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    v_actor_setting TEXT;
    v_actor_user_id INTEGER;
    v_event_type TEXT;
BEGIN
    v_actor_setting := current_setting('clinicease.actor_user_id', TRUE);
    IF v_actor_setting ~ '^[1-9][0-9]*$' THEN
        v_actor_user_id := v_actor_setting::INTEGER;
    END IF;

    IF TG_OP = 'INSERT' THEN
        INSERT INTO patient_queue_history (
            queue_entry_id, event_type, old_status, new_status,
            old_doctor_id, new_doctor_id, old_queue_date, new_queue_date,
            old_queue_number, new_queue_number, changed_by_user_id
        )
        VALUES (
            NEW.id, 'enqueued', NULL, NEW.status,
            NULL, NEW.doctor_id, NULL, NEW.queue_date,
            NULL, NEW.queue_number, v_actor_user_id
        );
        RETURN NEW;
    END IF;

    IF OLD.status IS DISTINCT FROM NEW.status
       OR OLD.doctor_id IS DISTINCT FROM NEW.doctor_id
       OR OLD.queue_date IS DISTINCT FROM NEW.queue_date
       OR OLD.queue_number IS DISTINCT FROM NEW.queue_number THEN
        IF NEW.status = 'skipped'
           AND OLD.status IN ('waiting', 'serving')
           AND OLD.queue_date < CURRENT_DATE THEN
            v_event_type := 'expired';
        ELSIF OLD.doctor_id IS DISTINCT FROM NEW.doctor_id
           OR OLD.queue_date IS DISTINCT FROM NEW.queue_date
           OR OLD.queue_number IS DISTINCT FROM NEW.queue_number THEN
            v_event_type := 'reassigned';
        ELSE
            v_event_type := 'status_changed';
        END IF;

        INSERT INTO patient_queue_history (
            queue_entry_id, event_type, old_status, new_status,
            old_doctor_id, new_doctor_id, old_queue_date, new_queue_date,
            old_queue_number, new_queue_number, changed_by_user_id
        )
        VALUES (
            NEW.id, v_event_type, OLD.status, NEW.status,
            OLD.doctor_id, NEW.doctor_id, OLD.queue_date, NEW.queue_date,
            OLD.queue_number, NEW.queue_number, v_actor_user_id
        );
    END IF;

    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION fn_sync_appointment_queue()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    v_entry patient_queue_entries%ROWTYPE;
    v_entry_exists BOOLEAN;
    v_queue_number INTEGER;
BEGIN
    SELECT * INTO v_entry
      FROM patient_queue_entries
     WHERE appointment_id = NEW.id
     FOR UPDATE;
    v_entry_exists := FOUND;

    IF NEW.status = 'approved'
       AND NEW.is_deleted = FALSE
       AND NEW.doctor_id IS NOT NULL THEN
        IF NOT v_entry_exists THEN
            v_queue_number := fn_next_patient_queue_number(NEW.appointment_date);
            INSERT INTO patient_queue_entries (
                appointment_id, doctor_id, queue_date, queue_number, status
            )
            VALUES (
                NEW.id, NEW.doctor_id, NEW.appointment_date, v_queue_number, 'waiting'
            );
        ELSIF v_entry.queue_date IS DISTINCT FROM NEW.appointment_date THEN
            v_queue_number := fn_next_patient_queue_number(NEW.appointment_date);
            UPDATE patient_queue_entries
               SET doctor_id = NEW.doctor_id,
                   queue_date = NEW.appointment_date,
                   queue_number = v_queue_number,
                   status = 'waiting',
                   assigned_at = clock_timestamp(),
                   updated_at = clock_timestamp()
             WHERE id = v_entry.id;
        ELSIF v_entry.status = 'cancelled' THEN
            v_queue_number := fn_next_patient_queue_number(NEW.appointment_date);
            UPDATE patient_queue_entries
               SET doctor_id = NEW.doctor_id,
                   queue_number = v_queue_number,
                   status = 'waiting',
                   assigned_at = clock_timestamp(),
                   updated_at = clock_timestamp()
             WHERE id = v_entry.id;
        ELSIF v_entry.doctor_id IS DISTINCT FROM NEW.doctor_id
           OR (TG_OP = 'UPDATE' AND OLD.appointment_time IS DISTINCT FROM NEW.appointment_time) THEN
            UPDATE patient_queue_entries
               SET doctor_id = NEW.doctor_id,
                   status = CASE WHEN status = 'completed' THEN status ELSE 'waiting' END,
                   updated_at = clock_timestamp()
             WHERE id = v_entry.id;
        END IF;
    ELSIF v_entry_exists THEN
        IF NEW.status = 'completed' THEN
            UPDATE patient_queue_entries
               SET status = 'completed',
                   updated_at = clock_timestamp()
             WHERE id = v_entry.id
               AND status IS DISTINCT FROM 'completed';
        ELSIF NEW.is_deleted IS TRUE OR NEW.status IN ('pending', 'rejected', 'cancelled') THEN
            UPDATE patient_queue_entries
               SET status = 'cancelled',
                   updated_at = clock_timestamp()
             WHERE id = v_entry.id
               AND status IS DISTINCT FROM 'cancelled';
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION fn_expire_old_patient_queue_entries()
RETURNS INTEGER
LANGUAGE plpgsql
AS $$
DECLARE
    v_expired_count INTEGER;
BEGIN
    UPDATE patient_queue_entries
       SET status = 'skipped',
           updated_at = clock_timestamp()
     WHERE queue_date < CURRENT_DATE
       AND status IN ('waiting', 'serving');

    GET DIAGNOSTICS v_expired_count = ROW_COUNT;
    RETURN v_expired_count;
END;
$$;

DROP TRIGGER IF EXISTS patient_queue_history_record ON patient_queue_entries;
CREATE TRIGGER patient_queue_history_record
AFTER INSERT OR UPDATE OF status, doctor_id, queue_date, queue_number
ON patient_queue_entries
FOR EACH ROW
EXECUTE FUNCTION fn_record_patient_queue_history();

DROP TRIGGER IF EXISTS appointments_sync_queue ON appointments;
CREATE TRIGGER appointments_sync_queue
AFTER INSERT OR UPDATE OF status, doctor_id, appointment_date, appointment_time, is_deleted
ON appointments
FOR EACH ROW
EXECUTE FUNCTION fn_sync_appointment_queue();

DO $backfill$
DECLARE
    v_appointment_id INTEGER;
BEGIN
    FOR v_appointment_id IN
        SELECT a.id
          FROM appointments a
         WHERE a.status = 'approved'
           AND a.is_deleted = FALSE
           AND a.doctor_id IS NOT NULL
           AND NOT EXISTS (
               SELECT 1
                 FROM patient_queue_entries q
                WHERE q.appointment_id = a.id
           )
         ORDER BY a.appointment_date, a.appointment_time, a.id
    LOOP
        UPDATE appointments
           SET status = status
         WHERE id = v_appointment_id;
    END LOOP;
END;
$backfill$;

COMMIT;
