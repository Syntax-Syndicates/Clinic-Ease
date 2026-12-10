// backend/routes/medicalRecordRoutes.js
const express = require('express');
const router = express.Router();
const medicalRecordController = require('../controllers/medicalRecordController');
const { verifyToken, checkRole } = require('../middleware/auth');

// Administrators may review records; doctors may only access records from their consultations.
router.get('/record/:id', verifyToken, checkRole(['admin', 'doctor']), medicalRecordController.getMedicalRecordById);

// Patients can view their own records, administrators can review records, and doctors are scoped to their records.
router.get('/:patientId', verifyToken, checkRole(['patient', 'admin', 'doctor']), medicalRecordController.getMedicalRecords);

// Medical-record management is reserved for doctors.
router.post('/', verifyToken, checkRole(['doctor']), medicalRecordController.createMedicalRecord);
router.put('/:id', verifyToken, checkRole(['doctor']), medicalRecordController.updateMedicalRecord);
router.delete('/:id', verifyToken, checkRole(['doctor']), medicalRecordController.deleteMedicalRecord);

module.exports = router;