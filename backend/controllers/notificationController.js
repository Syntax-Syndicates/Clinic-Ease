const notificationModel = require('../models/notificationModel');

const validId = (value) =>
    (typeof value === 'string' && /^[1-9]\d*$/.test(value) && Number.isSafeInteger(Number(value)))
    || (typeof value === 'number' && Number.isSafeInteger(value) && value > 0);

const getNotifications = async (req, res) => {
    if (!req.user.patientId) {
        return res.status(400).json({ error: 'Patient profile not found.' });
    }

    try {
        const notifications = await notificationModel.getNotifications(req.user.patientId);
        res.json(notifications);
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Failed to load notifications.' });
    }
};

const markNotificationRead = async (req, res) => {
    if (!req.user.patientId) {
        return res.status(400).json({ error: 'Patient profile not found.' });
    }
    if (!validId(req.params.id)) {
        return res.status(400).json({ error: 'Notification ID must be a positive integer.' });
    }

    try {
        const updated = await notificationModel.markNotificationRead(
            req.params.id,
            req.user.patientId
        );
        if (!updated) {
            return res.status(404).json({ error: 'Notification not found.' });
        }
        res.json({ message: 'Notification marked as read.' });
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Failed to update notification.' });
    }
};

module.exports = { getNotifications, markNotificationRead };
