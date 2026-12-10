const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const Module = require('node:module');
const path = require('node:path');
const vm = require('node:vm');

const databaseModulePath = require.resolve('../config/db');
require.cache[databaseModulePath] = new Module(databaseModulePath);
require.cache[databaseModulePath].exports = {};
require.cache[databaseModulePath].loaded = true;

const database = require('../config/db');
const reportModel = require('../models/reportModel');
const reportController = require('../controllers/reportController');

const makeResponse = () => ({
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

const withStubs = async (target, stubs, run) => {
    const originals = { ...target };
    Object.assign(target, stubs);
    try {
        await run();
    } finally {
        Object.keys(target).forEach((key) => {
            if (!Object.prototype.hasOwnProperty.call(originals, key)) {
                delete target[key];
            }
        });
        Object.assign(target, originals);
    }
};

test('doctor report model passes the authenticated doctor and inclusive range to PostgreSQL', async () => {
    const report = {
        total: 3,
        pending: 1,
        confirmed: 1,
        completed: 1,
        cancelled: 0,
        rejected: 0,
        consultationRecords: 2,
        appointments: [{ id: 1 }, { id: 2 }, { id: 3 }],
    };
    await withStubs(database, {
        query: async (statement, parameters) => {
            assert.equal(statement, 'CALL clinicease_report_doctor_appointments($1, $2, $3, NULL)');
            assert.deepEqual(parameters, [12, '2026-03-10', '2026-03-20']);
            return { rows: [{ result: report }] };
        },
    }, async () => {
        const report = await reportModel.getDoctorAppointmentReport(12, '2026-03-10', '2026-03-20');

        assert.deepEqual(report, {
            total: 3,
            pending: 1,
            confirmed: 1,
            completed: 1,
            cancelled: 0,
            rejected: 0,
            consultationRecords: 2,
            appointments: [{ id: 1 }, { id: 2 }, { id: 3 }],
        });
    });
});

test('doctor report uses the authenticated doctor ID and validates date ranges', async () => {
    let received;
    await withStubs(reportModel, {
        getDoctorAppointmentReport: async (...args) => {
            received = args;
            return { total: 0, appointments: [] };
        },
    }, async () => {
        const response = makeResponse();
        await reportController.getDoctorAppointmentReport({
            user: { role: 'doctor', doctorId: 12 },
            query: {
                start_date: '2026-03-10',
                end_date: '2026-03-20',
                doctor_id: '99',
            },
        }, response);

        assert.deepEqual(received, [12, '2026-03-10', '2026-03-20']);
        assert.equal(response.statusCode, 200);

        const invalidDateResponse = makeResponse();
        await reportController.getDoctorAppointmentReport({
            user: { role: 'doctor', doctorId: 12 },
            query: { start_date: '2026-02-30' },
        }, invalidDateResponse);

        assert.equal(invalidDateResponse.statusCode, 400);
        assert.equal(received[1], '2026-03-10');
    });
});

test('doctor report rejects a range whose start date is after its end date', async () => {
    const response = makeResponse();
    await reportController.getDoctorAppointmentReport({
        user: { role: 'doctor', doctorId: 12 },
        query: { start_date: '2026-03-21', end_date: '2026-03-20' },
    }, response);

    assert.equal(response.statusCode, 400);
    assert.equal(response.body.error, 'Start date must be on or before end date.');
});

test('CSV export includes the selected range, summary counts, and only the filtered appointments', () => {
    let downloadedCsv = '';
    const sandbox = {
        Blob: class {
            constructor(parts) {
                this.content = parts.join('');
            }
        },
        URL: {
            createObjectURL(blob) {
                downloadedCsv = blob.content;
                return 'blob:doctor-report';
            },
            revokeObjectURL() {},
        },
        document: {
            createElement() {
                return { click() {}, remove() {} };
            },
            body: { appendChild() {} },
        },
        setTimeout(callback) {
            callback();
        },
    };
    const reportSource = fs.readFileSync(
        path.join(__dirname, '../../frontend/js/doctor-reports.js'),
        'utf8'
    );
    const doctorReportView = vm.runInNewContext(`${reportSource}\ndoctorReportView;`, sandbox);
    doctorReportView.currentReport = {
        total: 1,
        pending: 0,
        confirmed: 1,
        completed: 0,
        cancelled: 0,
        consultationRecords: 1,
        appointments: [{
            id: 42,
            appointment_date: '2026-03-10',
            appointment_time: '09:00:00',
            patient_first_name: 'Patient,',
            patient_last_name: 'Example',
            status: 'approved',
            has_medical_record: true,
        }],
    };
    doctorReportView.currentStartDate = '2026-03-10';
    doctorReportView.currentEndDate = '2026-03-20';

    doctorReportView.exportReport();

    assert.match(downloadedCsv, /"Report range","2026-03-10","2026-03-20"/);
    assert.match(downloadedCsv, /"Confirmed appointments","1"/);
    assert.match(downloadedCsv, /"42","2026-03-10","09:00","Patient, Example","Confirmed","Recorded"/);
    assert.doesNotMatch(downloadedCsv, /43/);
});
