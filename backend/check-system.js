const path = require('path');
const { Client } = require('pg');

require('dotenv').config({ path: path.join(__dirname, '.env') });
require('./config/loadUserEnvironment')();

const requiredTables = [
    'users',
    'patients',
    'doctors',
    'appointments',
    'medical_records',
    'patient_queue_entries',
    'patient_queue_daily_counters',
    'patient_queue_history',
    'clinicease_notifications',
    'clinicease_appointment_reminders',
    'doctor_schedules',
    'doctor_unavailability',
];
const requiredColumns = [
    ['doctors', 'user_id'],
    ['doctors', 'is_active'],
    ['doctors', 'schedule_configured'],
    ['doctors', 'appointment_duration_minutes'],
    ['appointments', 'appointment_duration_minutes'],
    ['patient_queue_entries', 'appointment_id'],
    ['patient_queue_entries', 'queue_date'],
    ['patient_queue_entries', 'queue_number'],
    ['patient_queue_entries', 'status'],
    ['patient_queue_history', 'changed_by_user_id'],
    ['clinicease_notifications', 'patient_id'],
    ['clinicease_notifications', 'appointment_id'],
    ['clinicease_notifications', 'event_type'],
    ['clinicease_notifications', 'is_read'],
    ['clinicease_notifications', 'is_visible'],
    ['clinicease_notifications', 'email_status'],
    ['clinicease_notifications', 'scheduled_at'],
    ['clinicease_appointment_reminders', 'appointment_id'],
    ['clinicease_appointment_reminders', 'scheduled_at'],
    ['clinicease_appointment_reminders', 'status'],
];
const requiredProcedures = [
    'clinicease_auth_active_doctor',
    'clinicease_auth_register_patient',
    'clinicease_appointment_availability_inputs',
    'clinicease_appointment_cancel',
    'clinicease_appointment_create',
    'clinicease_appointment_decide',
    'clinicease_appointment_find_by_id',
    'clinicease_appointment_list_all',
    'clinicease_appointment_list_by_doctor',
    'clinicease_appointment_list_by_patient',
    'clinicease_appointment_update',
    'clinicease_notification_list',
    'clinicease_notification_mark_read',
    'clinicease_notifications_enqueue_due_reminders',
    'clinicease_notification_claim_email',
    'clinicease_notification_finish_email',
    'clinicease_queue_list',
    'clinicease_queue_get_patient',
    'clinicease_queue_update_status',
    'clinicease_doctor_create',
    'clinicease_doctor_delete',
    'clinicease_doctor_find_by_id',
    'clinicease_doctor_find_by_user_id',
    'clinicease_doctor_list',
    'clinicease_doctor_set_active',
    'clinicease_doctor_update',
    'clinicease_medical_record_create',
    'clinicease_medical_record_delete',
    'clinicease_medical_record_find_by_appointment',
    'clinicease_medical_record_find_by_id',
    'clinicease_medical_record_list_by_patient',
    'clinicease_medical_record_update',
    'clinicease_patient_create',
    'clinicease_patient_dashboard',
    'clinicease_patient_delete',
    'clinicease_patient_find_by_id',
    'clinicease_patient_find_by_user_id',
    'clinicease_patient_list',
    'clinicease_patient_update',
    'clinicease_patient_update_by_user_id',
    'clinicease_report_appointments',
    'clinicease_report_doctor_appointments',
    'clinicease_report_patients',
    'clinicease_user_create',
    'clinicease_user_find_by_id',
    'clinicease_user_find_by_username',
    'clinicease_user_update_password',
    'clinicease_user_update_password_by_username',
    'clinicease_user_update_username',
];
const requiredProcedureInputCounts = {
    clinicease_appointment_cancel: 3,
    clinicease_appointment_decide: 5,
    clinicease_appointment_update: 9,
    clinicease_medical_record_create: 8,
    clinicease_queue_update_status: 4,
    clinicease_notification_list: 1,
    clinicease_notification_mark_read: 2,
    clinicease_notifications_enqueue_due_reminders: 0,
    clinicease_notification_claim_email: 0,
    clinicease_notification_finish_email: 3,
    clinicease_report_doctor_appointments: 3,
};

const port = process.env.PORT || 3000;
const client = new Client({
    user: process.env.DB_USER || 'postgres',
    host: process.env.DB_HOST || 'localhost',
    database: process.env.DB_NAME || 'clinicease_db',
    password: process.env.DB_PASSWORD,
    port: Number(process.env.DB_PORT || 5432),
    connectionTimeoutMillis: 5000,
});
let connected = false;

async function checkSystem() {
    await client.connect();
    connected = true;

    const result = await client.query(
        `SELECT table_name
         FROM information_schema.tables
         WHERE table_schema = 'public'
           AND table_name = ANY($1::text[])`,
        [requiredTables]
    );

    const availableTables = new Set(result.rows.map((row) => row.table_name));
    const missingTables = requiredTables.filter((table) => !availableTables.has(table));

    if (missingTables.length > 0) {
        const queueTables = [
            'patient_queue_entries',
            'patient_queue_daily_counters',
            'patient_queue_history',
        ];
        const missingMigrations = missingTables.some((table) => queueTables.includes(table))
            ? ' Apply database/patient_queue_management.sql.'
            : '';
        const notificationMigration = missingTables.some((table) =>
            ['clinicease_notifications', 'clinicease_appointment_reminders'].includes(table)
        )
            ? ' Apply database/notifications.sql and database/Stored-Procedures/Notification_Procedures.sql.'
            : '';
        throw new Error(
            `Database is missing required tables: ${missingTables.join(', ')}.${missingMigrations}${notificationMigration}`
        );
    }

    const columnResult = await client.query(
        `SELECT table_name, column_name
         FROM information_schema.columns
         WHERE table_schema = 'public'
           AND table_name = ANY($1::text[])`,
        [[...new Set(requiredColumns.map(([table]) => table))]]
    );
    const availableColumns = new Set(
        columnResult.rows.map(({ table_name, column_name }) => `${table_name}.${column_name}`)
    );
    const missingColumns = requiredColumns
        .map(([table, column]) => `${table}.${column}`)
        .filter((column) => !availableColumns.has(column));
    if (missingColumns.length > 0) {
        const missingMigrations = [];
        if (missingColumns.some((column) =>
            column.startsWith('patient_queue_entries.')
            || column.startsWith('patient_queue_history.')
        )) {
            missingMigrations.push('database/patient_queue_management.sql');
        }
        if (missingColumns.some((column) =>
            ['doctors.schedule_configured', 'doctors.appointment_duration_minutes', 'appointments.appointment_duration_minutes'].includes(column)
        )) {
            missingMigrations.push('database/doctor_schedule_management.sql');
        }
        if (missingColumns.some((column) =>
            ['doctors.user_id', 'doctors.is_active'].includes(column)
        )) {
            missingMigrations.push('database/appointment_booking_approval.sql');
        }
        if (missingColumns.some((column) =>
            column.startsWith('clinicease_notifications.')
            || column.startsWith('clinicease_appointment_reminders.')
        )) {
            missingMigrations.push('database/notifications.sql');
        }
        throw new Error(
            `Database is missing required columns: ${missingColumns.join(', ')}. `
            + `Apply ${missingMigrations.join(' and ')}.`
        );
    }

    const procedureResult = await client.query(
        `SELECT routine_name
         FROM information_schema.routines
         WHERE routine_schema = 'public'
           AND routine_name = ANY($1::text[])
           AND routine_type = 'PROCEDURE'`,
        [requiredProcedures]
    );
    const availableProcedures = new Set(procedureResult.rows.map((row) => row.routine_name));
    const missingProcedures = requiredProcedures.filter((name) => !availableProcedures.has(name));
    if (missingProcedures.length > 0) {
        const notificationProcedures = missingProcedures.some((name) =>
            name.startsWith('clinicease_notification')
            || name.startsWith('clinicease_notifications_')
        )
            ? ' Also apply database/Stored-Procedures/Notification_Procedures.sql.'
            : '';
        throw new Error(
            `Database is missing stored procedures: ${missingProcedures.join(', ')}. `
            + `Apply every SQL file in database/Stored-Procedures.${notificationProcedures}`
        );
    }

    const notificationTriggerResult = await client.query(
        `SELECT EXISTS (
             SELECT 1
             FROM pg_trigger
             WHERE tgname = 'trg_clinicease_sync_appointment_notifications'
               AND tgrelid = 'public.appointments'::regclass
               AND NOT tgisinternal
         ) AS installed`
    );
    if (!notificationTriggerResult.rows[0].installed) {
        throw new Error(
            'Database is missing the appointment notification trigger. Apply database/notifications.sql.'
        );
    }

    const signatureResult = await client.query(
        `SELECT routines.routine_name,
                SUM(CASE WHEN parameters.parameter_mode IN ('IN', 'INOUT') THEN 1 ELSE 0 END) AS input_count
         FROM information_schema.parameters parameters
         JOIN information_schema.routines routines
           ON routines.specific_schema = parameters.specific_schema
          AND routines.specific_name = parameters.specific_name
         WHERE parameters.specific_schema = 'public'
           AND routines.routine_name = ANY($1::text[])
         GROUP BY routines.routine_name, routines.specific_name`,
        [Object.keys(requiredProcedureInputCounts)]
    );
    const availableInputCounts = new Map();
    for (const row of signatureResult.rows) {
        const counts = availableInputCounts.get(row.routine_name) || new Set();
        counts.add(Number(row.input_count));
        availableInputCounts.set(row.routine_name, counts);
    }
    const staleProcedures = Object.entries(requiredProcedureInputCounts)
        .filter(([name, count]) => !availableInputCounts.get(name)?.has(count))
        .map(([name, count]) => `${name} (${count} inputs)`);
    if (staleProcedures.length > 0) {
        throw new Error(
            `Database has outdated stored procedure signatures: ${staleProcedures.join(', ')}. `
            + 'Reapply the corresponding SQL files in database/Stored-Procedures.'
        );
    }

    const obsoleteWalkInResult = await client.query(
        `SELECT EXISTS (
             SELECT 1
             FROM information_schema.routines
             WHERE routine_schema = 'public'
               AND routine_type = 'PROCEDURE'
               AND routine_name = 'clinicease_queue_register_walk_in'
         ) AS has_walk_in_procedure,
         EXISTS (
             SELECT 1
             FROM information_schema.columns
             WHERE table_schema = 'public'
               AND table_name = 'appointments'
               AND column_name = 'is_walk_in'
         ) AS has_walk_in_column`
    );
    if (obsoleteWalkInResult.rows[0].has_walk_in_procedure || obsoleteWalkInResult.rows[0].has_walk_in_column) {
        throw new Error(
            'Database still has walk-in registration objects. Apply database/remove_walk_in.sql.'
        );
    }

    console.log('Database: connected; required tables and columns are present.');
    console.log('Database: all ClinicEase stored procedures are installed.');

    const response = await fetch(`http://localhost:${port}/api/health`, {
        signal: AbortSignal.timeout(5000),
    });

    if (!response.ok) {
        throw new Error(`API health check returned HTTP ${response.status}.`);
    }

    const health = await response.json();
    if (health.status !== 'OK') {
        throw new Error('API health check returned an unexpected response.');
    }

    console.log(`API: responding at http://localhost:${port}/api/health.`);
    console.log('System check passed.');
}

checkSystem()
    .catch((error) => {
        console.error(`System check failed: ${error.message}`);
        process.exitCode = 1;
    })
    .finally(async () => {
        if (connected) {
            await client.end();
        }
    });
