const callProcedure = require('../db/callProcedure');

const getAppointmentReport = () =>
    callProcedure('CALL clinicease_report_appointments(NULL)');

const getPatientReport = () =>
    callProcedure('CALL clinicease_report_patients(NULL)');

const getDoctorAppointmentReport = (doctorId, startDate, endDate) =>
    callProcedure(
        'CALL clinicease_report_doctor_appointments($1, $2, $3, NULL)',
        [doctorId, startDate, endDate]
    );

module.exports = { getAppointmentReport, getPatientReport, getDoctorAppointmentReport };
