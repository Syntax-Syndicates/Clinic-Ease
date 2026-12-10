const doctorReportView = {
    currentReport: null,
    currentStartDate: '',
    currentEndDate: '',

    async renderReports() {
        try {
            const report = await api.getDoctorAppointmentReport();
            this.currentReport = report;
            this.currentStartDate = '';
            this.currentEndDate = '';
            setTimeout(() => this.bindReportPage(), 0);

            return `
                <section class="doctor-reports" id="doctorReports" aria-labelledby="doctorReportsHeading">
                    <header class="doctor-reports-header">
                        <div>
                            <p class="appointment-eyebrow">DOCTOR WORKSPACE</p>
                            <h2 id="doctorReportsHeading">Appointment &amp; consultation reports</h2>
                            <p>Review your appointment activity and completed consultation records.</p>
                        </div>
                        <button class="doctor-report-export" type="button" data-export-report>
                            <i class="fas fa-download" aria-hidden="true"></i> Export report
                        </button>
                    </header>
                    <form class="doctor-report-filters" id="doctorReportFilters">
                        <label for="doctorReportStartDate">
                            <span>From</span>
                            <input id="doctorReportStartDate" name="start_date" type="date">
                        </label>
                        <label for="doctorReportEndDate">
                            <span>To</span>
                            <input id="doctorReportEndDate" name="end_date" type="date">
                        </label>
                        <button class="doctor-report-apply" type="submit">
                            <i class="fas fa-filter" aria-hidden="true"></i> Apply range
                        </button>
                        <button class="doctor-report-clear" id="doctorReportClear" type="button">Clear dates</button>
                    </form>
                    <p class="doctor-report-message" id="doctorReportMessage" role="status" aria-live="polite"></p>
                    <div class="doctor-report-results" id="doctorReportResults">
                        ${this.renderReportResults(report)}
                    </div>
                </section>
            `;
        } catch (error) {
            return `<div class="error">Error loading reports: ${components.escapeHtml(error.message)}</div>`;
        }
    },

    renderReportResults(report) {
        const stats = [
            ['Total appointments', report.total, 'fa-calendar-check'],
            ['Pending appointments', report.pending, 'fa-clock'],
            ['Confirmed appointments', report.confirmed, 'fa-circle-check'],
            ['Completed consultations', report.completed, 'fa-user-doctor'],
            ['Cancelled appointments', report.cancelled, 'fa-calendar-xmark'],
            ['Consultation records', report.consultationRecords, 'fa-notes-medical'],
        ];
        const statuses = [
            ['Pending', report.pending, 'pending'],
            ['Confirmed', report.confirmed, 'confirmed'],
            ['Completed', report.completed, 'completed'],
            ['Cancelled', report.cancelled, 'cancelled'],
            ['Rejected', report.rejected, 'rejected'],
        ];
        const maxStatusCount = Math.max(1, ...statuses.map(([, count]) => Number(count) || 0));
        const appointments = report.appointments || [];
        const appointmentRows = appointments.length
            ? appointments.map((appointment) => {
                const patientName = `${appointment.patient_first_name || ''} ${appointment.patient_last_name || ''}`.trim();
                const hasRecord = appointment.has_medical_record === true || appointment.has_medical_record === 'true';
                return `
                    <tr>
                        <td data-label="Appointment">${components.escapeHtml(appointment.id)}</td>
                        <td data-label="Date">${this.formatDate(appointment.appointment_date)}</td>
                        <td data-label="Time">${this.formatTime(appointment.appointment_time)}</td>
                        <td data-label="Patient">${components.escapeHtml(patientName || 'Patient')}</td>
                        <td data-label="Status"><span class="doctor-report-status status-${components.escapeHtml(appointment.status)}">${components.escapeHtml(this.statusLabel(appointment.status))}</span></td>
                        <td data-label="Consultation record">${hasRecord ? 'Recorded' : 'Not recorded'}</td>
                    </tr>
                `;
            }).join('')
            : '<tr><td class="doctor-report-empty" colspan="6">No appointments found for this date range.</td></tr>';

        return `
            <section class="doctor-report-stats" aria-label="Appointment summary">
                ${stats.map(([label, count, icon]) => `
                    <article class="doctor-report-stat">
                        <span class="doctor-report-stat-icon"><i class="fas ${icon}" aria-hidden="true"></i></span>
                        <div>
                            <h3>${label}</h3>
                            <strong>${Number(count) || 0}</strong>
                        </div>
                    </article>
                `).join('')}
            </section>
            <section class="doctor-report-chart" aria-labelledby="doctorReportChartHeading">
                <header>
                    <div>
                        <p class="appointment-eyebrow">STATUS OVERVIEW</p>
                        <h3 id="doctorReportChartHeading">Appointments by status</h3>
                    </div>
                    <span>${Number(report.total) || 0} total</span>
                </header>
                <div class="doctor-report-bars">
                    ${statuses.map(([label, count, key]) => {
                        const value = Number(count) || 0;
                        const width = Math.round((value / maxStatusCount) * 100);
                        return `
                            <div class="doctor-report-bar-row">
                                <span>${label}</span>
                                <div class="doctor-report-bar-track" role="progressbar" aria-label="${label} appointments" aria-valuemin="0" aria-valuemax="${maxStatusCount}" aria-valuenow="${value}">
                                    <span class="doctor-report-bar doctor-report-bar-${key}" style="width: ${width}%"></span>
                                </div>
                                <strong>${value}</strong>
                            </div>
                        `;
                    }).join('')}
                </div>
            </section>
            <section class="doctor-report-table-section" aria-labelledby="doctorReportAppointmentsHeading">
                <header>
                    <div>
                        <p class="appointment-eyebrow">APPOINTMENT HISTORY</p>
                        <h3 id="doctorReportAppointmentsHeading">Appointments and consultations</h3>
                    </div>
                    <span>${appointments.length} records</span>
                </header>
                <div class="doctor-report-table-wrap">
                    <table class="doctor-report-table">
                        <thead>
                            <tr>
                                <th scope="col">Appointment</th>
                                <th scope="col">Date</th>
                                <th scope="col">Time</th>
                                <th scope="col">Patient</th>
                                <th scope="col">Status</th>
                                <th scope="col">Consultation record</th>
                            </tr>
                        </thead>
                        <tbody>${appointmentRows}</tbody>
                    </table>
                </div>
            </section>
        `;
    },

    bindReportPage() {
        const root = document.getElementById('doctorReports');
        if (!root || root.dataset.bound === 'true') return;
        root.dataset.bound = 'true';
        const form = root.querySelector('#doctorReportFilters');
        const results = root.querySelector('#doctorReportResults');
        const message = root.querySelector('#doctorReportMessage');
        const startInput = root.querySelector('#doctorReportStartDate');
        const endInput = root.querySelector('#doctorReportEndDate');

        form.addEventListener('submit', async (event) => {
            event.preventDefault();
            const startDate = startInput.value;
            const endDate = endInput.value;
            if (startDate && endDate && startDate > endDate) {
                message.textContent = 'The start date must be on or before the end date.';
                return;
            }

            message.textContent = 'Loading report...';
            try {
                const report = await api.getDoctorAppointmentReport(startDate, endDate);
                this.currentReport = report;
                this.currentStartDate = startDate;
                this.currentEndDate = endDate;
                results.innerHTML = this.renderReportResults(report);
                message.textContent = startDate || endDate
                    ? `Report filtered${startDate ? ` from ${startDate}` : ''}${endDate ? ` through ${endDate}` : ''}.`
                    : 'Showing all appointment history.';
            } catch (error) {
                message.textContent = `Could not load report: ${error.message}`;
            }
        });

        root.querySelector('#doctorReportClear').addEventListener('click', () => {
            startInput.value = '';
            endInput.value = '';
            form.requestSubmit();
        });

        root.addEventListener('click', (event) => {
            if (event.target.closest('[data-export-report]')) {
                this.exportReport();
            }
        });
    },

    exportReport() {
        if (!this.currentReport) return;
        const report = this.currentReport;
        const rows = [
            ['Report range', this.currentStartDate || 'All dates', this.currentEndDate || 'All dates'],
            ['Total appointments', report.total],
            ['Pending appointments', report.pending],
            ['Confirmed appointments', report.confirmed],
            ['Completed consultations', report.completed],
            ['Cancelled appointments', report.cancelled],
            ['Rejected appointments', report.rejected],
            ['Consultation records', report.consultationRecords],
            [],
            ['Appointment ID', 'Date', 'Time', 'Patient', 'Status', 'Consultation record'],
            ...(report.appointments || []).map((appointment) => [
                appointment.id,
                String(appointment.appointment_date || '').slice(0, 10),
                String(appointment.appointment_time || '').slice(0, 5),
                `${appointment.patient_first_name || ''} ${appointment.patient_last_name || ''}`.trim(),
                this.statusLabel(appointment.status),
                appointment.has_medical_record === true || appointment.has_medical_record === 'true'
                    ? 'Recorded'
                    : 'Not recorded',
            ]),
        ];
        const csv = `\uFEFF${rows.map((row) => row.map((value) => this.csvCell(value)).join(',')).join('\r\n')}`;
        const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
        const link = document.createElement('a');
        link.href = url;
        link.download = 'doctor-appointment-report.csv';
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 0);
    },

    csvCell(value) {
        let text = String(value ?? '');
        if (/^[=+\-@]/.test(text)) text = `'${text}`;
        return `"${text.replace(/"/g, '""')}"`;
    },

    formatDate(value) {
        const dateValue = String(value || '').slice(0, 10);
        if (!dateValue) return '—';
        const date = new Date(`${dateValue}T00:00:00`);
        return Number.isNaN(date.getTime())
            ? components.escapeHtml(dateValue)
            : components.escapeHtml(date.toLocaleDateString(undefined, {
                year: 'numeric',
                month: 'short',
                day: 'numeric',
            }));
    },

    formatTime(value) {
        const [hours, minutes] = String(value || '').slice(0, 5).split(':').map(Number);
        if (!Number.isInteger(hours) || !Number.isInteger(minutes)) return '—';
        const hour = hours % 12 || 12;
        return `${hour}:${String(minutes).padStart(2, '0')} ${hours >= 12 ? 'PM' : 'AM'}`;
    },

    statusLabel(status) {
        return {
            pending: 'Pending',
            approved: 'Confirmed',
            completed: 'Completed',
            cancelled: 'Cancelled',
            rejected: 'Rejected',
        }[status] || 'Unknown';
    },
};
