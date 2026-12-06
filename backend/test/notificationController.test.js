const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

const databaseModulePath = require.resolve('../config/db');
require.cache[databaseModulePath] = new Module(databaseModulePath);
require.cache[databaseModulePath].exports = {};
require.cache[databaseModulePath].loaded = true;

const notificationModel = require('../models/notificationModel');
const notificationController = require('../controllers/notificationController');

const createResponse = () => ({
    statusCode: 200,
    status(code) {
        this.statusCode = code;
        return this;
    },
    json(body) {
        this.body = body;
        return this;
    },
});

test('notification history uses only the authenticated patient ID', async () => {
    const getNotifications = notificationModel.getNotifications;
    let receivedPatientId;
    try {
        notificationModel.getNotifications = async (patientId) => {
            receivedPatientId = patientId;
            return { notifications: [], unread_count: 0 };
        };
        const response = createResponse();

        await notificationController.getNotifications({
            user: { role: 'patient', patientId: 17 },
            query: { patient_id: '98' },
        }, response);

        assert.equal(receivedPatientId, 17);
        assert.equal(response.statusCode, 200);
        assert.deepEqual(response.body, { notifications: [], unread_count: 0 });
    } finally {
        notificationModel.getNotifications = getNotifications;
    }
});

test('mark-read ownership is scoped to the authenticated patient', async () => {
    const markNotificationRead = notificationModel.markNotificationRead;
    let received;
    try {
        notificationModel.markNotificationRead = async (...args) => {
            received = args;
            return false;
        };
        const response = createResponse();

        await notificationController.markNotificationRead({
            user: { role: 'patient', patientId: 17 },
            params: { id: '42' },
            body: { patient_id: 98 },
        }, response);

        assert.deepEqual(received, ['42', 17]);
        assert.equal(response.statusCode, 404);
        assert.deepEqual(response.body, { error: 'Notification not found.' });
    } finally {
        notificationModel.markNotificationRead = markNotificationRead;
    }
});

test('mark-read rejects malformed notification IDs without querying the model', async () => {
    const markNotificationRead = notificationModel.markNotificationRead;
    let called = false;
    try {
        notificationModel.markNotificationRead = async () => {
            called = true;
            return true;
        };
        const response = createResponse();

        await notificationController.markNotificationRead({
            user: { role: 'patient', patientId: 17 },
            params: { id: '1.5' },
        }, response);

        assert.equal(called, false);
        assert.equal(response.statusCode, 400);
    } finally {
        notificationModel.markNotificationRead = markNotificationRead;
    }
});
