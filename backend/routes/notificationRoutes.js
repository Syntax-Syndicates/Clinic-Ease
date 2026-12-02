const express = require('express');
const notificationController = require('../controllers/notificationController');
const { verifyToken, checkRole } = require('../middleware/auth');

const router = express.Router();
router.use(verifyToken, checkRole(['patient']));
router.get('/', notificationController.getNotifications);
router.patch('/:id/read', notificationController.markNotificationRead);

module.exports = router;
