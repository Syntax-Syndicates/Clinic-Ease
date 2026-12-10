const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const appointmentSource = fs.readFileSync(
    path.join(__dirname, '../../frontend/js/appointments.js'),
    'utf8'
);
const appointmentMethods = vm.runInNewContext(`${appointmentSource}\nappointmentMethods;`, {});

test('sorts appointments chronologically in ascending and descending order', () => {
    const appointments = [
        { id: 2, appointment_date: '2026-12-12', appointment_time: '09:00:00' },
        { id: 3, appointment_date: '2026-12-11', appointment_time: '10:00:00' },
        { id: 1, appointment_date: '2026-12-11', appointment_time: '08:30:00' },
    ];

    assert.deepEqual(
        Array.from(appointmentMethods.sortAppointmentsByDate(appointments), (item) => item.id),
        [1, 3, 2]
    );
    assert.deepEqual(
        Array.from(appointmentMethods.sortAppointmentsByDate(appointments, 'desc'), (item) => item.id),
        [2, 3, 1]
    );
});
