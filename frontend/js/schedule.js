const scheduleMethods = {
    async renderDoctorSchedule() {
        try {
            const schedule = await api.getDoctorSchedule();
            const weekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
            const workingDays = schedule.working_days || [];
            const dayCards = weekdays.map((day, weekday) => {
                const hours = workingDays.filter((entry) => Number(entry.weekday) === weekday);
                const isEnabled = hours.length > 0;
                const timeRows = (hours.length ? hours : [null]).map((range) => `
                    <span class="schedule-time-row" data-weekday="${weekday}">
                        <input type="time" class="schedule-start" data-weekday="${weekday}" value="${range ? String(range.start_time).slice(0, 5) : '09:00'}" aria-label="${day} start time" required>
                        <span>to</span>
                        <input type="time" class="schedule-end" data-weekday="${weekday}" value="${range ? String(range.end_time).slice(0, 5) : '17:00'}" aria-label="${day} end time" required>
                        <button class="schedule-remove-hours" type="button" data-weekday="${weekday}" aria-label="Remove ${day} hours"><i class="fas fa-times" aria-hidden="true"></i></button>
                    </span>
                `).join('');
                return `
                    <div class="schedule-day-card${isEnabled ? ' is-enabled' : ''}">
                        <label class="schedule-day-toggle">
                            <input type="checkbox" class="schedule-day-enabled" data-weekday="${weekday}" ${isEnabled ? 'checked' : ''}>
                            <strong>${day}</strong>
                            <span class="schedule-day-state">${isEnabled ? 'On schedule' : 'Off'}</span>
                        </label>
                        <span class="schedule-time-fields" data-weekday="${weekday}">
                            ${timeRows}
                            <button class="schedule-add-hours" type="button" data-weekday="${weekday}" aria-label="Add hours for ${day}"><i class="fas fa-plus" aria-hidden="true"></i> Add hours</button>
                        </span>
                    </div>
                `;
            }).join('');
            const unavailableDates = schedule.unavailable_dates || [];
            const unavailableRows = unavailableDates.length
                ? unavailableDates.map((item) => {
                    const date = String(item.unavailable_date).slice(0, 10);
                    const displayDate = new Date(`${date}T00:00:00`).toLocaleDateString(undefined, {
                        weekday: 'short',
                        month: 'short',
                        day: 'numeric',
                        year: 'numeric',
                    });
                    return `
                        <li class="unavailable-date-row">
                            <span class="unavailable-date-icon"><i class="fas fa-calendar-day" aria-hidden="true"></i></span>
                            <time class="unavailable-date-details" datetime="${components.escapeHtml(date)}">
                                <strong>${components.escapeHtml(displayDate)}</strong>
                                <small>${item.reason ? components.escapeHtml(item.reason) : 'No reason provided'}</small>
                            </time>
                            <button class="schedule-remove-date" type="button" onclick="app.removeUnavailableDate(${Number(item.id)})" aria-label="Remove blocked date ${components.escapeHtml(displayDate)}">
                                <i class="fas fa-trash-alt" aria-hidden="true"></i><span>Remove</span>
                            </button>
                        </li>
                    `;
                }).join('')
                : '<li class="schedule-empty-state"><i class="fas fa-calendar-check" aria-hidden="true"></i><span>No unavailable dates added yet.</span></li>';
            const today = new Date();
            const minDate = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;

            setTimeout(() => {
                const form = document.getElementById('doctorScheduleForm');
                form?.addEventListener('submit', (event) => {
                    event.preventDefault();
                    this.saveDoctorSchedule();
                });
                document.getElementById('unavailabilityForm')?.addEventListener('submit', (event) => {
                    event.preventDefault();
                    this.addUnavailableDate();
                });
                document.querySelectorAll('.schedule-day-enabled').forEach((checkbox) => {
                    checkbox.addEventListener('change', () => {
                        const weekday = checkbox.dataset.weekday;
                        const dayCard = checkbox.closest('.schedule-day-card');
                        dayCard.classList.toggle('is-enabled', checkbox.checked);
                        dayCard.querySelector('.schedule-day-state').textContent = checkbox.checked
                            ? 'On schedule'
                            : 'Off';
                        document.querySelectorAll(`.schedule-time-fields[data-weekday="${weekday}"] input, .schedule-time-fields[data-weekday="${weekday}"] button`).forEach((control) => {
                            control.disabled = !checkbox.checked;
                        });
                    });
                    checkbox.dispatchEvent(new Event('change'));
                });
                document.querySelectorAll('.schedule-add-hours').forEach((button) => {
                    button.addEventListener('click', () => this.addWorkingHoursRange(Number(button.dataset.weekday)));
                });
                document.querySelectorAll('.schedule-remove-hours').forEach((button) => {
                    button.addEventListener('click', () => this.removeWorkingHoursRange(button.closest('.schedule-time-row')));
                });
            }, 0);

            return `
                <section class="schedule-page" aria-labelledby="schedule-heading">
                    <header class="schedule-page-heading">
                        <div>
                            <p class="patient-eyebrow">YOUR AVAILABILITY</p>
                            <h2 id="schedule-heading">My Schedule</h2>
                            <p>Set the hours patients can book with you. Add another time block for split shifts; blocks on the same day cannot overlap.</p>
                        </div>
                        <span class="schedule-heading-icon" aria-hidden="true"><i class="fas fa-calendar-check"></i></span>
                    </header>
                    <form id="doctorScheduleForm" class="schedule-panel" aria-label="Working hours">
                        <div class="schedule-section-heading">
                            <div><h3>Weekly working hours</h3><p>Choose the days you are available and set one or more time blocks.</p></div>
                            <span class="schedule-section-tag"><i class="fas fa-clock" aria-hidden="true"></i> Local time</span>
                        </div>
                        <div class="schedule-days-grid">${dayCards}</div>
                        <div class="schedule-duration-row">
                            <div class="schedule-duration-copy">
                                <label for="appointment_duration">Consultation length</label>
                                <small>Each appointment slot uses this duration.</small>
                            </div>
                            <span class="schedule-duration-control">
                                <input id="appointment_duration" type="number" min="5" max="240" step="5" value="${Number(schedule.appointment_duration_minutes) || 30}" required>
                                <span>minutes</span>
                            </span>
                            <button class="btn-primary schedule-save-button" type="submit"><i class="fas fa-check" aria-hidden="true"></i> Save working hours</button>
                        </div>
                    </form>
                    <section class="schedule-panel unavailable-panel" aria-labelledby="unavailable-heading">
                        <div class="schedule-panel-heading">
                            <div>
                                <p class="patient-eyebrow">TIME OFF</p>
                                <h2 id="unavailable-heading">Unavailable dates</h2>
                                <p>Block a full day so patients cannot book new appointments.</p>
                            </div>
                            <i class="fas fa-calendar-times" aria-hidden="true"></i>
                        </div>
                        <form id="unavailabilityForm" class="unavailability-form">
                            <label class="schedule-field" for="unavailable_date"><span>Date</span><input id="unavailable_date" type="date" min="${minDate}" required></label>
                            <label class="schedule-field" for="unavailable_reason"><span>Reason <small>(optional)</small></span><input id="unavailable_reason" type="text" maxlength="500" placeholder="e.g. Clinic closed"></label>
                            <button class="btn-primary" type="submit"><i class="fas fa-ban" aria-hidden="true"></i> Block date</button>
                        </form>
                        <ul class="unavailable-date-list">${unavailableRows}</ul>
                    </section>
                </section>
            `;
        } catch (error) {
            return `<div class="error">Error loading schedule: ${components.escapeHtml(error.message)}</div>`;
        }
    },

    async saveDoctorSchedule() {
        const workingDays = [];
        document.querySelectorAll('.schedule-day-enabled:checked').forEach((checkbox) => {
            const weekday = Number(checkbox.dataset.weekday);
            document.querySelectorAll(`.schedule-time-row[data-weekday="${weekday}"]`).forEach((row) => {
                workingDays.push({
                    weekday,
                    start_time: row.querySelector('.schedule-start').value,
                    end_time: row.querySelector('.schedule-end').value,
                });
            });
        });
        const overlappingHours = workingDays.some((range, index) =>
            workingDays.slice(index + 1).some((other) =>
                range.weekday === other.weekday &&
                range.start_time < other.end_time &&
                range.end_time > other.start_time
            )
        );
        if (overlappingHours) {
            alert('Working hours for the same day cannot overlap. Change or remove the overlapping time block before saving.');
            return;
        }

        try {
            await api.updateDoctorSchedule({
                working_days: workingDays,
                appointment_duration_minutes: Number(document.getElementById('appointment_duration').value),
            });
            alert('Working hours saved. Booking availability has been updated.');
            await this.loadView('schedule');
        } catch (error) {
            alert(`Could not save working hours: ${error.message}`);
        }
    },

    addWorkingHoursRange(weekday) {
        const container = document.querySelector(`.schedule-time-fields[data-weekday="${weekday}"]`);
        if (!container) return;
        const existingRanges = Array.from(container.querySelectorAll('.schedule-time-row'))
            .map((row) => ({
                start: row.querySelector('.schedule-start').value,
                end: row.querySelector('.schedule-end').value,
            }))
            .filter((range) => range.start && range.end && range.start < range.end)
            .map((range) => ({
                start: Number(range.start.slice(0, 2)) * 60 + Number(range.start.slice(3, 5)),
                end: Number(range.end.slice(0, 2)) * 60 + Number(range.end.slice(3, 5)),
            }));
        const candidateStarts = Array.from({ length: 40 }, (_, index) => index * 30)
            .sort((first, second) =>
                Math.abs(first - 13 * 60) - Math.abs(second - 13 * 60) || second - first
            );
        const start = candidateStarts.find((candidate) =>
            existingRanges.every((range) => candidate + 240 <= range.start || candidate >= range.end)
        );
        if (start === undefined) {
            alert('There is no four-hour block available on this day without overlapping existing hours. Change an existing block before adding another.');
            return;
        }
        const formatTime = (minutes) =>
            `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
        const row = document.createElement('span');
        row.className = 'schedule-time-row';
        row.dataset.weekday = weekday;
        row.innerHTML = `
            <input type="time" class="schedule-start" data-weekday="${weekday}" value="${formatTime(start)}" aria-label="Start time" required>
            <span>to</span>
            <input type="time" class="schedule-end" data-weekday="${weekday}" value="${formatTime(start + 240)}" aria-label="End time" required>
            <button class="schedule-remove-hours" type="button" data-weekday="${weekday}" aria-label="Remove hours"><i class="fas fa-times" aria-hidden="true"></i></button>
        `;
        container.insertBefore(row, container.querySelector('.schedule-add-hours'));
        row.querySelectorAll('input, button').forEach((control) => {
            control.disabled = !document.querySelector(`.schedule-day-enabled[data-weekday="${weekday}"]`).checked;
        });
        row.querySelector('.schedule-remove-hours').addEventListener('click', () => this.removeWorkingHoursRange(row));
    },

    removeWorkingHoursRange(row) {
        const weekday = row.dataset.weekday;
        const rows = document.querySelectorAll(`.schedule-time-row[data-weekday="${weekday}"]`);
        if (rows.length === 1) {
            row.querySelector('.schedule-start').value = '09:00';
            row.querySelector('.schedule-end').value = '17:00';
            const checkbox = document.querySelector(`.schedule-day-enabled[data-weekday="${weekday}"]`);
            checkbox.checked = false;
            checkbox.dispatchEvent(new Event('change'));
            return;
        }
        row.remove();
    },

    async addUnavailableDate() {
        try {
            await api.addDoctorUnavailableDate(
                document.getElementById('unavailable_date').value,
                document.getElementById('unavailable_reason').value.trim()
            );
            await this.loadView('schedule');
        } catch (error) {
            alert(`Could not block date: ${error.message}`);
        }
    },

    async removeUnavailableDate(id) {
        try {
            await api.deleteDoctorUnavailableDate(id);
            await this.loadView('schedule');
        } catch (error) {
            alert(`Could not remove unavailable date: ${error.message}`);
        }
    },

};
