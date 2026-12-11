// backend/controllers/reportController.js
const reportModel = require('../models/reportModel');

const isValidDate = (value) => {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        return false;
    }
    try {
        return new Date(`${value}T00:00:00.000Z`).toISOString().slice(0, 10) === value;
    } catch (error) {
        return false;
    }
};

const getAppointmentReport = async (req, res) => {
    try {
        res.json(await reportModel.getAppointmentReport());
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Failed to generate report' });
    }
};

const getPatientReport = async (req, res) => {
    try {
        res.json(await reportModel.getPatientReport());
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Failed to generate report' });
    }
};

const getDoctorAppointmentReport = async (req, res) => {
    try {
        const { start_date: startDate, end_date: endDate } = req.query || {};
        if ((startDate && !isValidDate(startDate)) || (endDate && !isValidDate(endDate))) {
            return res.status(400).json({ error: 'Report dates must use valid YYYY-MM-DD values.' });
        }
        if (startDate && endDate && startDate > endDate) {
            return res.status(400).json({ error: 'Start date must be on or before end date.' });
        }
        const doctorId = Number(req.user.doctorId);
        if (!Number.isSafeInteger(doctorId) || doctorId <= 0) {
            return res.status(403).json({ error: 'Doctor profile not found.' });
        }
        res.json(await reportModel.getDoctorAppointmentReport(
            doctorId,
            startDate || null,
            endDate || null
        ));
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Failed to generate doctor appointment report' });
    }
};

module.exports = { getAppointmentReport, getPatientReport, getDoctorAppointmentReport };