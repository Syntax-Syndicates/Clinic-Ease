const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { Client } = require('pg');

const databaseUrl = process.env.NOTIFICATION_TEST_DATABASE_URL;

test('notification triggers, ownership, reminders, and email claims work in PostgreSQL', {
    skip: !databaseUrl && 'Set NOTIFICATION_TEST_DATABASE_URL to an isolated disposable test database.',
}, async () => {
    const databaseName = new URL(databaseUrl).pathname.replace(/^\//, '');
    assert.match(databaseName, /test|notification/i, 'test database name must include test or notification');

    const schema = `clinicease_notification_test_${crypto.randomBytes(6).toString('hex')}`;
    const client = new Client({ connectionString: databaseUrl });
    await client.connect();
    try {
        await client.query(`CREATE SCHEMA ${schema}`);
        await client.query(`SET search_path TO ${schema}`);
        await client.query(`
            CREATE TABLE patients (
                id INTEGER PRIMARY KEY,
                email TEXT,
                is_deleted BOOLEAN NOT NULL DEFAULT FALSE
            );
            CREATE TABLE doctors (
                id INTEGER PRIMARY KEY,
                first_name TEXT NOT NULL,
                last_name TEXT NOT NULL
            );
            CREATE TABLE appointments (
                id INTEGER PRIMARY KEY,
                patient_id INTEGER REFERENCES patients(id),
                doctor_id INTEGER REFERENCES doctors(id),
                appointment_date DATE NOT NULL,
                appointment_time TIME NOT NULL,
                status TEXT NOT NULL,
                rejection_reason TEXT,
                is_deleted BOOLEAN NOT NULL DEFAULT FALSE
            );
            INSERT INTO patients (id, email) VALUES (1, 'patient@example.com'), (2, 'other@example.com');
            INSERT INTO doctors (id, first_name, last_name) VALUES (1, 'Casey', 'Doctor');
            INSERT INTO appointments (id, patient_id, doctor_id, appointment_date, appointment_time, status)
            SELECT appointment_id, 1, 1, CURRENT_DATE + 3, TIME '10:00', 'pending'
            FROM generate_series(1, 4) AS sequence(appointment_id);
        `);

        const migrationPath = path.join(__dirname, '..', '..', 'database', 'notifications.sql');
        const proceduresPath = path.join(
            __dirname,
            '..',
            '..',
            'database',
            'Stored-Procedures',
            'Notification_Procedures.sql'
        );
        await client.query(fs.readFileSync(migrationPath, 'utf8'));
        await client.query(fs.readFileSync(proceduresPath, 'utf8'));

        await client.query("UPDATE appointments SET status = 'approved' WHERE id = 1");
        await client.query("UPDATE appointments SET status = 'rejected', rejection_reason = 'Unavailable' WHERE id = 2");
        await client.query("UPDATE appointments SET status = 'cancelled' WHERE id = 3");
        await client.query("UPDATE appointments SET status = 'approved' WHERE id = 4");
        await client.query("UPDATE appointments SET status = 'cancelled' WHERE id = 4");

        const scheduled = await client.query(`
            SELECT EXTRACT(EPOCH FROM (
                (a.appointment_date + a.appointment_time) AT TIME ZONE CURRENT_SETTING('TIMEZONE')
                - r.scheduled_at
            ))::INTEGER AS seconds_before,
            r.status
            FROM clinicease_appointment_reminders r
            JOIN appointments a ON a.id = r.appointment_id
            WHERE r.appointment_id = 1
        `);
        assert.equal(scheduled.rows[0].seconds_before, 86400);
        assert.equal(scheduled.rows[0].status, 'pending');

        const cancelledReminder = await client.query(
            'SELECT status FROM clinicease_appointment_reminders WHERE appointment_id = 4'
        );
        assert.equal(cancelledReminder.rows[0].status, 'cancelled');

        await client.query(`
            UPDATE clinicease_appointment_reminders
               SET scheduled_at = CURRENT_TIMESTAMP - INTERVAL '1 second'
             WHERE appointment_id = 1
        `);
        const enqueued = await client.query('CALL clinicease_notifications_enqueue_due_reminders(NULL)');
        const enqueuedAgain = await client.query('CALL clinicease_notifications_enqueue_due_reminders(NULL)');
        assert.equal(enqueued.rows[0].result.enqueued, 1);
        assert.equal(enqueuedAgain.rows[0].result.enqueued, 0);

        const listed = await client.query('CALL clinicease_notification_list($1, NULL)', [1]);
        const otherPatientListed = await client.query('CALL clinicease_notification_list($1, NULL)', [2]);
        assert.equal(listed.rows[0].result.notifications.length, 6);
        assert.equal(otherPatientListed.rows[0].result.notifications.length, 0);

        const approvalId = listed.rows[0].result.notifications.find(
            (item) => item.event_type === 'approved' && item.appointment_date
        ).id;
        const foreignRead = await client.query(
            'CALL clinicease_notification_mark_read($1, $2, NULL)',
            [approvalId, 2]
        );
        const ownedRead = await client.query(
            'CALL clinicease_notification_mark_read($1, $2, NULL)',
            [approvalId, 1]
        );
        assert.equal(foreignRead.rows[0].result, false);
        assert.equal(ownedRead.rows[0].result, true);

        const claimedIds = [];
        for (let count = 0; count < 10; count += 1) {
            const claimed = await client.query('CALL clinicease_notification_claim_email(NULL)');
            if (!claimed.rows[0].result) break;
            claimedIds.push(claimed.rows[0].result.id);
            await client.query(
                'CALL clinicease_notification_finish_email($1, $2, $3, NULL)',
                [claimed.rows[0].result.id, 'sent', null]
            );
        }
        assert.equal(claimedIds.length, 6);
        assert.equal(new Set(claimedIds).size, claimedIds.length);
        assert.ok((await client.query("SELECT COUNT(*)::INTEGER AS count FROM appointments WHERE status IN ('approved', 'rejected', 'cancelled')")).rows[0].count > 0);
    } finally {
        await client.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
        await client.end();
    }
});
