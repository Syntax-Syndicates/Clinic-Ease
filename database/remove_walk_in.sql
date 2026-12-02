-- Remove walk-in registration after patient_queue_management.sql has been applied.
-- Existing appointments and their queue entries remain unchanged.
BEGIN;

DROP PROCEDURE IF EXISTS clinicease_queue_register_walk_in(integer, integer, integer);
ALTER TABLE appointments DROP COLUMN IF EXISTS is_walk_in;

COMMIT;
