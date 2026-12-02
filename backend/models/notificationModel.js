const callProcedure = require('../db/callProcedure');

const getNotifications = (patientId) =>
    callProcedure('CALL clinicease_notification_list($1, NULL)', [patientId]);

const markNotificationRead = (notificationId, patientId) =>
    callProcedure('CALL clinicease_notification_mark_read($1, $2, NULL)', [
        notificationId,
        patientId,
    ]);

const enqueueDueReminders = () =>
    callProcedure('CALL clinicease_notifications_enqueue_due_reminders(NULL)');

const claimEmail = () =>
    callProcedure('CALL clinicease_notification_claim_email(NULL)');

const finishEmail = (notificationId, status, error = null) =>
    callProcedure('CALL clinicease_notification_finish_email($1, $2, $3, NULL)', [
        notificationId,
        status,
        error,
    ]);

module.exports = {
    getNotifications,
    markNotificationRead,
    enqueueDueReminders,
    claimEmail,
    finishEmail,
};
