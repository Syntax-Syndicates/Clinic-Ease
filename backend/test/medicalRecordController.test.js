const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const databaseModulePath = require.resolve('../config/db');
require.cache[databaseModulePath] = new Module(databaseModulePath);
require.cache[databaseModulePath].exports = {};
require.cache[databaseModulePath].loaded = true;
const medicalRecordModel = require('../models/medicalRecordModel');
const medicalRecordController = require('../controllers/medicalRecordController');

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

const withModelStubs = async (stubs, run) => {
    const originals = { ...medicalRecordModel };
    Object.assign(medicalRecordModel, stubs);
    try {
        await run();
    } finally {
        Object.assign(medicalRecordModel, originals);
    }
};

test('doctor record lists include only records from the signed-in doctor', async () => {
    await withModelStubs({
        getMedicalRecordsByPatientId: async () => [
            { id: 1, doctor_id: 7 },
            { id: 2, doctor_id: 8 },
        ],
    }, async () => {
        const response = makeResponse();
        await medicalRecordController.getMedicalRecords({
            params: { patientId: '23' },
            user: { role: 'doctor', doctorId: 7 },
        }, response);

        assert.equal(response.statusCode, 200);
        assert.deepEqual(response.body, [{ id: 1, doctor_id: 7 }]);
    });
});

test('doctor record detail hides records belonging to another doctor', async () => {
    await withModelStubs({
        getMedicalRecordById: async () => ({ id: 3, doctor_id: 8 }),
    }, async () => {
        const response = makeResponse();
        await medicalRecordController.getMedicalRecordById({
            params: { id: '3' },
            user: { role: 'doctor', doctorId: 7 },
        }, response);

        assert.equal(response.statusCode, 404);
        assert.equal(response.body.error, 'Medical record not found');
    });
});

test('doctors cannot edit another doctor medical record', async () => {
    let updateCalled = false;
    await withModelStubs({
        getMedicalRecordById: async () => ({ id: 3, doctor_id: 8 }),
        updateMedicalRecord: async () => { updateCalled = true; },
    }, async () => {
        const response = makeResponse();
        await medicalRecordController.updateMedicalRecord({
            params: { id: '3' },
            body: { diagnosis: 'Changed' },
            user: { role: 'doctor', doctorId: 7 },
        }, response);

        assert.equal(response.statusCode, 404);
        assert.equal(updateCalled, false);
    });
});

test('doctor can update a record from their own consultation', async () => {
    let updatedId = null;
    await withModelStubs({
        getMedicalRecordById: async () => ({ id: 3, doctor_id: 7 }),
        updateMedicalRecord: async (id) => { updatedId = id; },
    }, async () => {
        const response = makeResponse();
        await medicalRecordController.updateMedicalRecord({
            params: { id: '3' },
            body: { diagnosis: 'Updated diagnosis' },
            user: { role: 'doctor', doctorId: 7 },
        }, response);

        assert.equal(response.statusCode, 200);
        assert.equal(updatedId, '3');
    });
});

test('administrators cannot create or edit medical records', async () => {
    let createCalled = false;
    let updateCalled = false;
    await withModelStubs({
        createMedicalRecord: async () => { createCalled = true; },
        getMedicalRecordById: async () => ({ id: 3, doctor_id: 7 }),
        updateMedicalRecord: async () => { updateCalled = true; },
    }, async () => {
        const createResponse = makeResponse();
        await medicalRecordController.createMedicalRecord({
            body: {},
            user: { id: 1, role: 'admin' },
        }, createResponse);

        const updateResponse = makeResponse();
        await medicalRecordController.updateMedicalRecord({
            params: { id: '3' },
            body: {},
            user: { role: 'admin', doctorId: null },
        }, updateResponse);

        assert.equal(createResponse.statusCode, 403);
        assert.equal(updateResponse.statusCode, 403);
        assert.equal(createCalled, false);
        assert.equal(updateCalled, false);
    });
});

test('doctor cannot create a record with another doctor identity', async () => {
    let createCalled = false;
    await withModelStubs({
        createMedicalRecord: async () => { createCalled = true; },
    }, async () => {
        const response = makeResponse();
        await medicalRecordController.createMedicalRecord({
            body: { appointment_id: 4, patient_id: 23, doctor_id: 8 },
            user: { id: 2, role: 'doctor', doctorId: 7 },
        }, response);

        assert.equal(response.statusCode, 403);
        assert.equal(createCalled, false);
    });
});

test('doctor can create a record for their own approved consultation', async () => {
    let createdRecord = null;
    await withModelStubs({
        createMedicalRecord: async (data, actorUserId) => {
            createdRecord = { data, actorUserId };
            return { status: 'created', id: 12 };
        },
    }, async () => {
        const response = makeResponse();
        await medicalRecordController.createMedicalRecord({
            body: { appointment_id: 4, patient_id: 23, doctor_id: 7 },
            user: { id: 2, role: 'doctor', doctorId: 7 },
        }, response);

        assert.equal(response.statusCode, 201);
        assert.equal(response.body.id, 12);
        assert.equal(createdRecord.data.doctor_id, 7);
        assert.equal(createdRecord.actorUserId, 2);
    });
});
