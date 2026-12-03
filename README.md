# Clinic-Ease

## Backend configuration

The backend reads configuration from environment variables, so `.env` files are optional. On Windows, configure the following as user or system environment variables:

- `DB_HOST` (defaults to `localhost`)
- `DB_NAME` (defaults to `clinicease_db`)
- `DB_USER` (defaults to `postgres`)
- `DB_PASSWORD` (the PostgreSQL password for the configured database)
- `DB_PORT` (defaults to `5432`)
- `JWT_SECRET` (the secret used to sign authentication tokens)

At startup, the backend loads any missing settings from the current Windows user's environment, so restarting VS Code after changing them is not required.

## Patient notifications and email

Patients can open **Notification history** on their dashboard to see appointment approval, rejection, cancellation, and reminder updates, including the doctor, date, time, and current status. Unread notifications can be marked as read. The API uses the authenticated patient's profile ID and does not accept a patient ID from the request.

For existing databases, apply `database/notifications.sql` after the core appointment schema and then run `database/Stored-Procedures/Notification_Procedures.sql`. Apply both scripts on new databases after `database/schema.sql` and the other migrations. Re-run the stored-procedure script whenever it changes. `npm run check` verifies that the notification tables and procedures exist.

To enable Gmail delivery, configure these environment variables (as Windows user variables or in the backend process environment):

- `SMTP_HOST=smtp.gmail.com`
- `SMTP_PORT=465`
- `SMTP_SECURE=true`
- `SMTP_USER` (the clinic's Gmail address)
- `SMTP_PASS` (a Gmail App Password, not the account password)
- `SMTP_FROM` (optional sender name/address; defaults to `SMTP_USER`)

Enable 2-Step Verification on the clinic's Google account, create an App Password, and store it only in the environment. Never commit SMTP credentials. When SMTP credentials are absent, in-system notices and reminders continue to work; email delivery is disabled. Delivery failures are logged and recorded against the outbox entry without affecting appointment updates. Failed sends are not automatically retried to avoid duplicate messages; delivery is at-most-once because SMTP cannot guarantee exactly-once behavior across a process or network failure.

Approved appointments receive one reminder scheduled for exactly 24 hours before the appointment, based on the PostgreSQL server time zone. Appointments approved less than 24 hours in advance do not receive a late reminder. Pending reminders are cancelled if an appointment is rejected, cancelled, deleted, or rescheduled to less than 24 hours away. The backend worker checks due work every five seconds; actual email delivery can be delayed if the service is offline, under load, or waiting on SMTP. Run backend checks and tests with `npm --prefix backend run check` and `npm --prefix backend test`. Database behavior is tested when `NOTIFICATION_TEST_DATABASE_URL` points to a dedicated disposable PostgreSQL database whose name contains `test` or `notification`; the integration test creates and drops its own isolated schema.

## Appointment availability

Doctors can manage structured working hours by weekday, consultation duration (5-240 minutes in 5-minute increments), and unavailable dates from **My Schedule**. The appointment availability endpoint returns only future slots that fit the doctor's hours and duration; unavailable dates cannot be booked. Each appointment stores the duration in effect when it is booked, so later schedule-duration changes do not alter existing bookings. Doctors with no structured schedule yet continue using their existing text schedule until they save working hours.

For an existing database, apply `database/appointment_availability.sql`, `database/appointment_booking_approval.sql` (if not already applied), `database/doctor_schedule_management.sql`, and `database/patient_queue_management.sql` before deploying the updated backend. The schedule migration adds the per-appointment duration and backfills existing appointments using each doctor's current configured duration. New database setups should apply these scripts after `database/schema.sql`.

Doctors manage their schedule through `GET/PUT /api/doctors/me/schedule`, `POST /api/doctors/me/unavailability`, and `DELETE /api/doctors/me/unavailability/:id`. The authenticated endpoint `GET /api/appointments/availability?doctor_id=<id>&date=YYYY-MM-DD` returns the available start times. Booking requests are revalidated against current hours and date exceptions; schedule changes and bookings are serialized per doctor.

## Doctor accounts and appointment approvals

For an existing database, apply `database/appointment_booking_approval.sql` and then deploy the backend. Apply it after `database/appointment_availability.sql` when upgrading an existing installation. New databases should use the updated `database/schema.sql`; the approval migration is safe to apply afterward as well. Doctors added by an administrator sign in with their email address and assigned password. New appointment requests remain pending until the assigned doctor approves or rejects them; rejection reasons are shown to patients.

Doctors can change their login username in Account Settings. Their username is independent of their contact email; changing the email in the admin doctor profile updates the login username to that email.

## Patient queue

Queue entries are stored in `patient_queue_entries`, linked one-to-one with appointments; `patient_queue_daily_counters` allocates clinic-wide numbers and `patient_queue_history` records status and reassignment events, timestamps, and the authenticated user when available. The database is the source of truth for both staff and patient queue views.

Queue numbers are assigned when a doctor approves an appointment—not by scheduled appointment time. Allocation is serialized per clinic date, numbers are unique across all doctors for that date, and each date starts at 1. Numbers are not reused during the date. Existing numbers are preserved during migration; approved appointments that have never had a queue number are seeded in appointment-time order.

Queue statuses are Waiting, Serving, Completed, Skipped, and Cancelled. Pending and rejected appointments do not appear in the active queue. Cancelling an appointment marks its queue entry Cancelled; rescheduling an approved appointment moves its entry to the new date and allocates a new number when the date changes. Completed queue entries also complete the appointment, and an administrator may still add its medical record if one has not yet been created. Only one patient can be Serving for a doctor on a date. Queue status changes are allowed only on the appointment date.

On queue and appointment reads, unresolved Waiting or Serving entries from previous dates are changed to Skipped and written to history, so they are not left active indefinitely. Staff queue displays refresh every 10 seconds. Doctors can only access and update their own queue. Patients have a **My Queue** view backed by the same queue records, including the current serving number for the doctor and date.

The queue API provides staff `GET /api/queue?date=YYYY-MM-DD&doctor_id=<id>`, patient-only `GET /api/queue/me`, and `PUT /api/queue/:appointmentId/status`.

All patients enter the queue through the same appointment workflow: a patient books an available appointment time, and the assigned doctor approves it. This avoids a separate, immediate-registration path that bypasses appointment selection and approval, and keeps queue entries tied to scheduled appointments.

Existing databases should apply `database/remove_walk_in.sql` after `database/patient_queue_management.sql`, then reapply the stored procedures. This drops the obsolete walk-in procedure and `appointments.is_walk_in` marker; existing appointment and queue records are preserved.

## Stored procedures

ClinicEase uses PostgreSQL stored procedures for runtime database reads and writes. Each operation has its own SQL file in `database/Stored-Procedures`; backend models issue an explicit `CALL` to the procedure they need and bind inputs positionally (for example, `CALL clinicease_appointment_decide($1, $2, $3, $4, $5, NULL)`). PostgreSQL uses `$1`, `$2`, etc. instead of MySQL's `?` placeholders. The shared caller in `backend/db/callProcedure.js` executes the statement, and procedures return results through a final JSONB `OUT` parameter.

Execute every `*.sql` file in `database/Stored-Procedures` after the schema and migrations, and before deploying the updated backend. Re-run changed procedure files on existing databases as well; the admin dashboard's appointment report now includes today's schedule. In PowerShell, run `Get-ChildItem .\database\Stored-Procedures\*.sql | ForEach-Object { psql -d clinicease_db -f $_.FullName }` (replace the database name if needed). New databases should apply `database/schema.sql`, `database/appointment_availability.sql`, `database/appointment_booking_approval.sql`, `database/doctor_schedule_management.sql`, and `database/patient_queue_management.sql` first. Existing databases should apply any missing migrations first, including `database/remove_walk_in.sql` when upgrading from a version that had walk-in registration. The system check verifies the queue tables, required columns, and updated procedure signatures.