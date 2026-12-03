const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

const databaseModulePath = require.resolve('../config/db');
require.cache[databaseModulePath] = new Module(databaseModulePath);
require.cache[databaseModulePath].exports = {};
require.cache[databaseModulePath].loaded = true;

const notificationModel = require('../models/notificationModel');
const { createEmail } = require('../services/notificationEmail');
const { createTransporter, processDueNotifications } = require('../services/notificationEmailWorker');

const notification = {
    id: 8,
    event_type: 'approved',
    title: 'Appointment approved',
    message: 'Your appointment was approved.',
    doctor_name: 'Dr. Example',
    appointment_date: '2027-01-03',
    appointment_time: '10:30:00',
    appointment_status: 'approved',
    email: 'patient@example.com',
};

test('appointment email contains appointment details and escapes HTML content', () => {
    const email = createEmail({
        ...notification,
        doctor_name: '<img src=x onerror=alert(1)>',
        message: 'Approved & confirmed.',
    }, 'ClinicEase <clinic@example.com>');

    assert.equal(email.to, 'patient@example.com');
    assert.equal(email.subject, 'Appointment approved | ClinicEase');
    assert.match(email.text, /Date: 2027-01-03/);
    assert.match(email.text, /Time: 10:30:00/);
    assert.match(email.html, /&lt;img src=x onerror=alert\(1\)&gt;/);
    assert.doesNotMatch(email.html, /<img src=x/);
    assert.match(email.html, /Approved &amp; confirmed\./);
});

test('SMTP transport is not created without credentials and rejects invalid ports', () => {
    assert.equal(createTransporter({ SMTP_USER: '', SMTP_PASS: '' }), null);
    assert.throws(
        () => createTransporter({ SMTP_USER: 'clinic', SMTP_PASS: 'secret', SMTP_PORT: '70000' }),
        /SMTP_PORT/
    );
    assert.throws(
        () => createTransporter({
            SMTP_USER: 'clinic',
            SMTP_PASS: 'secret',
            SMTP_SECURE: 'sometimes',
        }),
        /SMTP_SECURE/
    );
});

test('email templates reject unsupported notification types', () => {
    assert.throws(
        () => createEmail({ ...notification, event_type: 'unknown' }, 'ClinicEase <clinic@example.com>'),
        /Unsupported notification event type/
    );
});

test('email delivery failures are recorded without escaping the worker cycle', async () => {
    const original = {
        enqueueDueReminders: notificationModel.enqueueDueReminders,
        claimEmail: notificationModel.claimEmail,
        finishEmail: notificationModel.finishEmail,
    };
    const finished = [];
    const loggedErrors = [];
    const originalConsoleError = console.error;
    let claimCount = 0;
    try {
        console.error = (...args) => loggedErrors.push(args);
        notificationModel.enqueueDueReminders = async () => ({ enqueued: 0 });
        notificationModel.claimEmail = async () => {
            claimCount += 1;
            return claimCount === 1 ? notification : null;
        };
        notificationModel.finishEmail = async (...args) => {
            finished.push(args);
        };

        await processDueNotifications({
            sendMail: async () => {
                throw new Error('SMTP unavailable');
            },
        }, 'ClinicEase <clinic@example.com>');

        assert.deepEqual(finished, [[8, 'failed', 'SMTP unavailable']]);
        assert.equal(loggedErrors.length, 1);
    } finally {
        console.error = originalConsoleError;
        notificationModel.enqueueDueReminders = original.enqueueDueReminders;
        notificationModel.claimEmail = original.claimEmail;
        notificationModel.finishEmail = original.finishEmail;
    }
});
