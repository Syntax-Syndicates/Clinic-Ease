const nodemailer = require('nodemailer');
const notificationModel = require('../models/notificationModel');
const { createEmail } = require('./notificationEmail');

const POLL_INTERVAL_MS = 5000;
const MAX_EMAILS_PER_CYCLE = 50;

const createTransporter = (environment = process.env) => {
    const host = environment.SMTP_HOST || 'smtp.gmail.com';
    const port = Number(environment.SMTP_PORT || 465);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
        throw new Error('SMTP_PORT must be a valid TCP port.');
    }
    const secureValue = environment.SMTP_SECURE;
    if (secureValue && !['true', 'false'].includes(secureValue.toLowerCase())) {
        throw new Error('SMTP_SECURE must be either true or false.');
    }
    if (!environment.SMTP_USER || !environment.SMTP_PASS) {
        return null;
    }

    return nodemailer.createTransport({
        host,
        port,
        secure: environment.SMTP_SECURE
            ? environment.SMTP_SECURE.toLowerCase() === 'true'
            : port === 465,
        auth: {
            user: environment.SMTP_USER,
            pass: environment.SMTP_PASS,
        },
    });
};

const processDueNotifications = async (transporter, fromAddress) => {
    await notificationModel.enqueueDueReminders();
    if (!transporter) return;

    for (let count = 0; count < MAX_EMAILS_PER_CYCLE; count += 1) {
        const notification = await notificationModel.claimEmail();
        if (!notification) return;

        try {
            await transporter.sendMail(createEmail(notification, fromAddress));
            await notificationModel.finishEmail(notification.id, 'sent');
        } catch (error) {
            console.error(`Notification email ${notification.id} failed:`, error);
            try {
                await notificationModel.finishEmail(notification.id, 'failed', error.message);
            } catch (finishError) {
                console.error(`Could not record failure for notification email ${notification.id}:`, finishError);
            }
        }
    }
};

let timer;
let cycleRunning = false;

const start = () => {
    if (timer) return;

    let transporter = null;
    try {
        transporter = createTransporter();
    } catch (error) {
        console.error('Notification email delivery is disabled by invalid SMTP configuration:', error);
    }
    const fromAddress = process.env.SMTP_FROM || process.env.SMTP_USER;
    if (!transporter && !process.env.SMTP_USER && !process.env.SMTP_PASS) {
        console.warn('Notification email delivery is disabled; configure SMTP_USER and SMTP_PASS.');
    }

    const runCycle = async () => {
        if (cycleRunning) return;
        cycleRunning = true;
        try {
            await processDueNotifications(transporter, fromAddress);
        } catch (error) {
            console.error('Notification worker cycle failed:', error);
        } finally {
            cycleRunning = false;
        }
    };

    timer = setInterval(runCycle, POLL_INTERVAL_MS);
    runCycle();
};

module.exports = { createTransporter, processDueNotifications, start };
