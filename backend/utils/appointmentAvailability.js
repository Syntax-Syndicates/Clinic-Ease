const SLOT_DURATION_MINUTES = 30;
const DAY_INDEX = {
    sun: 0,
    mon: 1,
    tue: 2,
    wed: 3,
    thu: 4,
    fri: 5,
    sat: 6,
};

class AvailabilityError extends Error {
    constructor(message, status = 400) {
        super(message);
        this.name = 'AvailabilityError';
        this.status = status;
    }
}

const localDateString = (date) => {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
};

const parseDate = (value, now = new Date(), allowPast = false) => {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        throw new AvailabilityError('Date must use YYYY-MM-DD format.');
    }

    const [year, month, day] = value.split('-').map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));
    if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
        throw new AvailabilityError('Appointment date is not a valid calendar date.');
    }
    if (!allowPast && value < localDateString(now)) {
        throw new AvailabilityError('Appointment date cannot be in the past.');
    }

    return { year, month, day, weekday: date.getUTCDay() };
};

const parseTime = (value, requireSlotBoundary = true, slotDurationMinutes = SLOT_DURATION_MINUTES) => {
    if (typeof value !== 'string') {
        throw new AvailabilityError('Time must use HH:MM format.');
    }

    const match = value.match(/^([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/);
    if (!match || (match[3] && Number(match[3]) !== 0)) {
        throw new AvailabilityError('Time must use HH:MM format.');
    }

    const hour = Number(match[1]);
    const minute = Number(match[2]);
    if (requireSlotBoundary && minute % slotDurationMinutes !== 0) {
        throw new AvailabilityError(`Appointment start times must be on a ${slotDurationMinutes}-minute boundary.`);
    }

    return hour * 60 + minute;
};

const parseScheduleTime = (value) => {
    const normalized = value.trim().toLowerCase();
    const twelveHour = normalized.match(/^(1[0-2]|0?[1-9])(?::([0-5]\d))?\s*([ap])m$/);
    if (twelveHour) {
        let hour = Number(twelveHour[1]) % 12;
        if (twelveHour[3] === 'p') hour += 12;
        return hour * 60 + Number(twelveHour[2] || 0);
    }

    const twentyFourHour = normalized.match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
    if (twentyFourHour) {
        return Number(twentyFourHour[1]) * 60 + Number(twentyFourHour[2]);
    }

    throw new AvailabilityError('Doctor schedule uses an unsupported time format.', 422);
};

const expandDays = (value) => {
    const days = [];
    for (const range of value.split(',')) {
        const [startName, endName] = range.trim().toLowerCase().split('-');
        const start = DAY_INDEX[startName];
        const end = DAY_INDEX[endName || startName];
        if (start === undefined || end === undefined) {
            throw new AvailabilityError('Doctor schedule uses an unsupported weekday format.', 422);
        }

        let day = start;
        while (true) {
            if (!days.includes(day)) days.push(day);
            if (day === end) break;
            day = (day + 1) % 7;
        }
    }
    return days;
};

const parseSchedule = (schedule) => {
    if (typeof schedule !== 'string' || !schedule.trim()) {
        throw new AvailabilityError('Doctor availability has not been configured.', 422);
    }

    const dayNames = '(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)';
    const dayExpression = `${dayNames}(?:\\s*-\\s*${dayNames})?(?:\\s*,\\s*${dayNames}(?:\\s*-\\s*${dayNames})?)*`;
    const segments = schedule.split(';').map((segment) => segment.trim()).filter(Boolean);
    if (segments.length === 0) {
        throw new AvailabilityError('Doctor availability has not been configured.', 422);
    }

    return segments.map((segment) => {
        const match = segment.match(new RegExp(`^(${dayExpression})\\s+(.+?)\\s*-\\s*(.+)$`, 'i'));
        if (!match) {
            throw new AvailabilityError('Doctor schedule must use formats such as Mon-Fri 08:00-17:00.', 422);
        }

        const start = parseScheduleTime(match[2]);
        const end = parseScheduleTime(match[3]);
        if (start >= end) {
            throw new AvailabilityError('Doctor schedule end time must be after its start time.', 422);
        }

        return { days: expandDays(match[1]), start, end };
    });
};

const formatTime = (minutes) => {
    const hour = String(Math.floor(minutes / 60)).padStart(2, '0');
    const minute = String(minutes % 60).padStart(2, '0');
    return `${hour}:${minute}`;
};

const normalizeWorkingHours = (schedule) => {
    if (Array.isArray(schedule)) {
        return schedule.map((entry) => {
            if (!entry || typeof entry !== 'object') {
                throw new AvailabilityError('Each working day must include a weekday, start time, and end time.');
            }
            const weekday = entry.weekday;
            if (typeof weekday !== 'number' || !Number.isInteger(weekday) || weekday < 0 || weekday > 6) {
                throw new AvailabilityError('Working-day weekday must be between 0 (Sunday) and 6 (Saturday).');
            }
            const start = parseTime(String(entry.start_time).slice(0, 5), false);
            const end = parseTime(String(entry.end_time).slice(0, 5), false);
            if (start >= end) {
                throw new AvailabilityError('Working-day end time must be after its start time.');
            }
            return { weekday, start, end };
        });
    }

    return parseSchedule(schedule).flatMap((range) =>
        range.days.map((weekday) => ({ weekday, start: range.start, end: range.end }))
    );
};

const validateWorkingHours = (workingHours, appointmentDurationMinutes) => {
    if (!Array.isArray(workingHours)) {
        throw new AvailabilityError('working_days must be an array.');
    }
    if (!Number.isInteger(appointmentDurationMinutes) ||
        appointmentDurationMinutes < 5 ||
        appointmentDurationMinutes > 240 ||
        appointmentDurationMinutes % 5 !== 0) {
        throw new AvailabilityError('Appointment duration must be between 5 and 240 minutes in 5-minute increments.');
    }

    const ranges = normalizeWorkingHours(workingHours);
    for (let index = 0; index < ranges.length; index += 1) {
        for (let otherIndex = index + 1; otherIndex < ranges.length; otherIndex += 1) {
            const range = ranges[index];
            const other = ranges[otherIndex];
            if (range.weekday === other.weekday && range.start < other.end && range.end > other.start) {
                throw new AvailabilityError('Working hours for the same day cannot overlap.');
            }
        }
    }
    return ranges;
};

const timeToMinutes = (value) => {
    const match = String(value).match(/^([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/);
    if (!match) return null;
    return Number(match[1]) * 60 + Number(match[2]);
};

const getOccupiedAppointment = (value, defaultDuration) => {
    const time = typeof value === 'string' ? value : value && value.appointment_time;
    const duration = value && typeof value === 'object'
        ? Number(value.appointment_duration_minutes)
        : defaultDuration;
    return {
        start: timeToMinutes(time),
        duration: Number.isInteger(duration) && duration > 0 ? duration : defaultDuration,
    };
};

const isInFuture = (date, startMinutes, now = new Date()) => {
    const today = localDateString(now);
    if (date > today) return true;
    if (date < today) return false;
    return startMinutes > now.getHours() * 60 + now.getMinutes();
};

const assertAppointmentAvailableBySchedule = (
    schedule,
    dateValue,
    timeValue,
    now = new Date(),
    { appointmentDurationMinutes = SLOT_DURATION_MINUTES, unavailableDates = [] } = {}
) => {
    const date = parseDate(dateValue, now);
    const start = parseTime(timeValue, false);
    if (!isInFuture(dateValue, start, now)) {
        throw new AvailabilityError('Appointment time must be in the future.');
    }
    if (unavailableDates.includes(dateValue)) {
        throw new AvailabilityError('The doctor is unavailable on the selected date.', 409);
    }

    const ranges = normalizeWorkingHours(schedule).filter((range) => range.weekday === date.weekday);
    const withinSchedule = ranges.some((range) =>
        start >= range.start &&
        start + appointmentDurationMinutes <= range.end &&
        (start - range.start) % appointmentDurationMinutes === 0
    );
    if (!withinSchedule) {
        throw new AvailabilityError("The selected time is outside the doctor's availability.", 409);
    }
    return start;
};

const assertDoctorWorkingAt = (
    schedule,
    dateValue,
    timeValue,
    now = new Date(),
    { appointmentDurationMinutes = SLOT_DURATION_MINUTES, unavailableDates = [] } = {}
) => {
    const date = parseDate(dateValue, now, true);
    const start = parseTime(timeValue, false);
    if (unavailableDates.includes(dateValue)) {
        throw new AvailabilityError('The doctor is unavailable on the selected date.', 409);
    }

    const isWithinWorkingHours = normalizeWorkingHours(schedule)
        .filter((range) => range.weekday === date.weekday)
        .some((range) =>
            start >= range.start && start + appointmentDurationMinutes <= range.end
        );
    if (!isWithinWorkingHours) {
        throw new AvailabilityError('The doctor is not scheduled to accept walk-ins at this time.', 409);
    }
};

const hasOverlap = (timeValue, occupiedTimes, appointmentDurationMinutes = SLOT_DURATION_MINUTES) => {
    const start = timeToMinutes(timeValue);
    if (start === null) return true;
    const end = start + appointmentDurationMinutes;

    return occupiedTimes.some((value) => {
        const occupiedAppointment = getOccupiedAppointment(value, appointmentDurationMinutes);
        if (occupiedAppointment.start === null) return true;
        const occupiedEnd = occupiedAppointment.start + occupiedAppointment.duration;
        return start < occupiedEnd && end > occupiedAppointment.start;
    });
};

const getAvailableSlots = (
    schedule,
    dateValue,
    occupiedTimes = [],
    now = new Date(),
    { appointmentDurationMinutes = SLOT_DURATION_MINUTES, unavailableDates = [] } = {}
) => {
    const date = parseDate(dateValue, now);
    if (unavailableDates.includes(dateValue)) return [];
    const occupied = occupiedTimes.map((value) =>
        getOccupiedAppointment(value, appointmentDurationMinutes)
    );
    const ranges = normalizeWorkingHours(schedule).filter((range) => range.weekday === date.weekday);
    const slots = new Set();

    for (const range of ranges) {
        for (let start = range.start; start + appointmentDurationMinutes <= range.end; start += appointmentDurationMinutes) {
            if (
                isInFuture(dateValue, start, now) &&
                !occupied.some((occupiedAppointment) =>
                    occupiedAppointment.start !== null &&
                    start < occupiedAppointment.start + occupiedAppointment.duration &&
                    start + appointmentDurationMinutes > occupiedAppointment.start
                )
            ) {
                slots.add(formatTime(start));
            }
        }
    }

    return [...slots].sort();
};

module.exports = {
    AvailabilityError,
    SLOT_DURATION_MINUTES,
    assertAppointmentAvailableBySchedule,
    assertDoctorWorkingAt,
    getAvailableSlots,
    hasOverlap,
    parseDate,
    parseTime,
    parseSchedule,
    normalizeWorkingHours,
    validateWorkingHours,
};
