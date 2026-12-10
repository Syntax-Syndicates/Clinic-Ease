const appointmentMethods = {
    sortAppointmentsByDate(appointments, direction = 'asc') {
        const sortDirection = direction === 'desc' ? -1 : 1;
        return [...appointments].sort((left, right) => {
            const leftDate = String(left.appointment_date || '').slice(0, 10);
            const rightDate = String(right.appointment_date || '').slice(0, 10);
            const dateOrder = leftDate.localeCompare(rightDate);
            if (dateOrder !== 0) return dateOrder * sortDirection;

            const leftTime = String(left.appointment_time || '').slice(0, 8);
            const rightTime = String(right.appointment_time || '').slice(0, 8);
            const timeOrder = leftTime.localeCompare(rightTime);
            if (timeOrder !== 0) return timeOrder * sortDirection;

            return (Number(left.id) - Number(right.id)) * sortDirection;
        });
    },

    async renderAppointments() {
        try {
            const appointments = await api.getAppointments();
            const role = window.currentUser.role;
            const isDoctor = role === 'doctor';
            if (role === 'admin') {
                return this.renderAdminAppointments(appointments);
            }
            if (isDoctor) {
                return this.renderDoctorAppointments(appointments);
            }

            return this.renderPatientAppointments(appointments);
        } catch (error) {
            return `<div class="error">Error loading appointments: ${components.escapeHtml(error.message)}</div>`;
        }
    },

    renderPatientAppointments(appointments) {
        const statusLabels = {
            pending: 'Awaiting approval',
            approved: 'Confirmed',
            rejected: 'Not approved',
            completed: 'Completed',
            cancelled: 'Cancelled',
        };
        const formatDate = (value) => {
            const dateValue = String(value || '').slice(0, 10);
            const date = new Date(`${dateValue}T00:00:00`);
            return Number.isNaN(date.getTime())
                ? components.escapeHtml(dateValue || 'Date pending')
                : components.escapeHtml(date.toLocaleDateString(undefined, {
                    weekday: 'short',
                    year: 'numeric',
                    month: 'short',
                    day: 'numeric',
                }));
        };
        const formatTime = (value) => {
            const [hours, minutes] = String(value || '').slice(0, 5).split(':').map(Number);
            if (!Number.isInteger(hours) || !Number.isInteger(minutes)) return components.escapeHtml(value || 'Time pending');
            const hour = hours % 12 || 12;
            return `${hour}:${String(minutes).padStart(2, '0')} ${hours >= 12 ? 'PM' : 'AM'}`;
        };

        return `
            <section class="patient-appointments" aria-labelledby="patient-appointments-heading">
                <header class="patient-appointments-header">
                    <div>
                        <p class="appointment-eyebrow">YOUR VISITS</p>
                        <h2 id="patient-appointments-heading">Appointments</h2>
                        <p>Review your visit details and request a new appointment.</p>
                    </div>
                    <button class="btn-add appointment-book-button" type="button" onclick="app.showBookAppointmentModal()">
                        <i class="fas fa-plus" aria-hidden="true"></i> Book an appointment
                    </button>
                </header>
                ${appointments.length
                    ? `<div class="patient-appointment-list">
                        ${appointments.map((appointment) => {
                            const status = Object.prototype.hasOwnProperty.call(statusLabels, appointment.status)
                                ? appointment.status
                                : 'unknown';
                            const doctorName = `${appointment.doctor_first_name || ''} ${appointment.doctor_last_name || ''}`.trim();
                            const queueDetails = appointment.queue_number !== null
                                && appointment.queue_number !== undefined
                                && appointment.queue_number !== ''
                                ? `#${components.escapeHtml(appointment.queue_number)}${appointment.queue_status ? ` · ${components.escapeHtml(appointment.queue_status)}` : ''}`
                                : '';
                            const reason = appointment.rejection_reason
                                ? `<div class="patient-appointment-note"><span>Update</span><p>${components.escapeHtml(appointment.rejection_reason)}</p></div>`
                                : '';
                            const notes = appointment.notes
                                ? `<div class="patient-appointment-note"><span>Your note</span><p>${components.escapeHtml(appointment.notes)}</p></div>`
                                : '';
                            const cancelAction = ['pending', 'approved'].includes(status)
                                ? `<button class="patient-appointment-cancel" type="button" onclick="app.cancelAppointment(${Number(appointment.id)})">Cancel appointment</button>`
                                : '';
                            return `
                                <article class="patient-appointment-card">
                                    <div class="patient-appointment-card-header">
                                        <div class="patient-appointment-date">
                                            <span class="patient-appointment-date-icon"><i class="fas fa-calendar-check" aria-hidden="true"></i></span>
                                            <div>
                                                <span class="patient-appointment-label">DATE &amp; TIME</span>
                                                <strong>${formatDate(appointment.appointment_date)}</strong>
                                                <span class="patient-appointment-time">${formatTime(appointment.appointment_time)}</span>
                                            </div>
                                        </div>
                                        <span class="appointment-status-badge status-${status}">${statusLabels[status] || 'Status unavailable'}</span>
                                    </div>
                                    <div class="patient-appointment-details">
                                        <div class="patient-appointment-detail">
                                            <span>Doctor</span>
                                            <strong>${doctorName ? `Dr. ${components.escapeHtml(doctorName)}` : 'Doctor to be confirmed'}</strong>
                                            ${appointment.specialization ? `<small>${components.escapeHtml(appointment.specialization)}</small>` : ''}
                                        </div>
                                        ${queueDetails ? `<div class="patient-appointment-detail"><span>Queue</span><strong>${queueDetails}</strong></div>` : ''}
                                    </div>
                                    ${reason}${notes}
                                    ${cancelAction ? `<footer class="patient-appointment-footer">${cancelAction}</footer>` : ''}
                                </article>
                            `;
                        }).join('')}
                    </div>`
                    : `
                        <div class="patient-appointments-empty">
                            <span class="appointment-empty-icon"><i class="fas fa-calendar-plus" aria-hidden="true"></i></span>
                            <h3>No appointments yet</h3>
                            <p>When you book a visit, its date, doctor, and status will appear here.</p>
                        </div>
                    `}
            </section>
        `;
    },

    renderDoctorAppointments(appointments) {
        const statusOptions = [
            ['pending', 'Pending'],
            ['approved', 'Approved'],
            ['rejected', 'Rejected'],
            ['completed', 'Completed'],
            ['cancelled', 'Cancelled'],
        ];
        const sortedAppointments = this.sortAppointmentsByDate(appointments);

        setTimeout(() => {
            const searchInput = document.getElementById('appointmentSearch');
            const statusFilter = document.getElementById('appointmentStatusFilter');
            const dateFilter = document.getElementById('appointmentDateFilter');
            const sortOrder = document.getElementById('appointmentSortOrder');
            const clearButton = document.getElementById('clearAppointmentFilters');
            const results = document.getElementById('appointmentResults');
            if (!searchInput || !statusFilter || !dateFilter || !sortOrder || !clearButton || !results) return;

            const updateResults = () => {
                const searchText = searchInput.value.trim().toLowerCase();
                const selectedStatus = statusFilter.value;
                const selectedDate = dateFilter.value;
                const filteredAppointments = sortedAppointments.filter((appointment) => {
                    const appointmentDate = String(appointment.appointment_date || '').slice(0, 10);
                    const patientName = `${appointment.patient_first_name || ''} ${appointment.patient_last_name || ''}`;
                    const searchableText = [
                        appointment.id,
                        patientName,
                        appointment.patient_email,
                        appointment.patient_contact_number,
                        appointment.appointment_date,
                        appointment.appointment_time,
                        appointment.status,
                        appointment.queue_number,
                        appointment.queue_status,
                        appointment.notes,
                        appointment.rejection_reason,
                    ].join(' ').toLowerCase();

                    return (!searchText || searchableText.includes(searchText)) &&
                        (!selectedStatus || appointment.status === selectedStatus) &&
                        (!selectedDate || appointmentDate === selectedDate);
                });
                results.innerHTML = this.renderDoctorAppointmentResults(
                    this.sortAppointmentsByDate(filteredAppointments, sortOrder.value),
                    appointments.length
                );
            };

            searchInput.addEventListener('input', updateResults);
            statusFilter.addEventListener('change', updateResults);
            dateFilter.addEventListener('change', updateResults);
            sortOrder.addEventListener('change', updateResults);
            clearButton.addEventListener('click', () => {
                searchInput.value = '';
                statusFilter.value = '';
                dateFilter.value = '';
                sortOrder.value = 'asc';
                updateResults();
                searchInput.focus();
            });
        }, 0);

        return `
            <section class="appointment-management" aria-labelledby="appointment-management-heading">
                <header class="appointment-management-header">
                    <div>
                        <p class="appointment-eyebrow">DOCTOR WORKSPACE</p>
                        <h2 id="appointment-management-heading">My appointments</h2>
                        <p>Review patient details, manage requests, and follow queue status.</p>
                    </div>
                </header>
                <section class="appointment-toolbar appointment-toolbar-doctor" aria-label="Search and filter appointments">
                    <label class="appointment-search-field" for="appointmentSearch">
                        <i class="fas fa-search" aria-hidden="true"></i>
                        <input id="appointmentSearch" type="search" aria-label="Search appointments" placeholder="Search patient, ID, or notes" autocomplete="off">
                    </label>
                    <label class="appointment-filter-field" for="appointmentStatusFilter">
                        <span>Status</span>
                        <select id="appointmentStatusFilter">
                            <option value="">All statuses</option>
                            ${statusOptions.map(([value, label]) => `<option value="${value}">${label}</option>`).join('')}
                        </select>
                    </label>
                    <label class="appointment-filter-field" for="appointmentDateFilter">
                        <span>Appointment date</span>
                        <input id="appointmentDateFilter" type="date">
                    </label>
                    <label class="appointment-filter-field" for="appointmentSortOrder">
                        <span>Sort by date</span>
                        <select id="appointmentSortOrder">
                            <option value="asc">Oldest first</option>
                            <option value="desc">Newest first</option>
                        </select>
                    </label>
                    <button id="clearAppointmentFilters" class="appointment-clear-filters" type="button">
                        <i class="fas fa-rotate-left" aria-hidden="true"></i> Clear filters
                    </button>
                </section>
                <div id="appointmentResults" class="appointment-results" aria-live="polite" aria-relevant="all">
                    ${this.renderDoctorAppointmentResults(sortedAppointments, appointments.length)}
                </div>
            </section>
        `;
    },

    renderDoctorAppointmentResults(appointments, totalAppointments) {
        if (totalAppointments === 0) {
            return `
                <div class="appointment-empty-state">
                    <span class="appointment-empty-icon"><i class="fas fa-calendar-xmark" aria-hidden="true"></i></span>
                    <h3>No appointments yet</h3>
                    <p>Appointments assigned to you will appear here.</p>
                </div>
            `;
        }
        if (appointments.length === 0) {
            return `
                <div class="appointment-empty-state appointment-no-results">
                    <span class="appointment-empty-icon"><i class="fas fa-magnifying-glass" aria-hidden="true"></i></span>
                    <h3>No matching appointments</h3>
                    <p>Try changing your search terms or filters.</p>
                </div>
            `;
        }

        const statusLabels = {
            pending: 'Pending',
            approved: 'Approved',
            rejected: 'Rejected',
            completed: 'Completed',
            cancelled: 'Cancelled',
        };
        const queueStatuses = ['waiting', 'serving', 'completed', 'skipped', 'cancelled'];
        const formatDate = (value) => {
            const dateValue = String(value || '').slice(0, 10);
            const date = new Date(`${dateValue}T00:00:00`);
            return Number.isNaN(date.getTime())
                ? components.escapeHtml(dateValue || '—')
                : components.escapeHtml(date.toLocaleDateString(undefined, {
                    year: 'numeric',
                    month: 'short',
                    day: 'numeric',
                }));
        };
        const formatTime = (value) => {
            const [hours, minutes] = String(value || '').slice(0, 5).split(':').map(Number);
            if (!Number.isInteger(hours) || !Number.isInteger(minutes)) return components.escapeHtml(value || '—');
            const hour = hours % 12 || 12;
            return `${hour}:${String(minutes).padStart(2, '0')} ${hours >= 12 ? 'PM' : 'AM'}`;
        };

        return `
            <p class="appointment-results-summary" role="status">
                Showing <strong>${appointments.length}</strong> of <strong>${totalAppointments}</strong> appointments
            </p>
            <div class="appointment-table-wrap">
                <table class="appointment-table appointment-table-doctor">
                    <caption class="appointment-table-caption">Your appointments and patient queue details</caption>
                    <thead>
                        <tr>
                            <th scope="col">Date &amp; time</th>
                            <th scope="col">Patient</th>
                            <th scope="col">Status</th>
                            <th scope="col">Queue</th>
                            <th scope="col">Notes</th>
                            <th scope="col">Actions</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${appointments.map((appointment) => {
                            const patientName = `${appointment.patient_first_name || ''} ${appointment.patient_last_name || ''}`.trim() || 'Unknown patient';
                            const status = Object.prototype.hasOwnProperty.call(statusLabels, appointment.status)
                                ? appointment.status
                                : 'unknown';
                            const statusLabel = statusLabels[status] || 'Unknown';
                            const queueStatus = queueStatuses.includes(appointment.queue_status)
                                ? appointment.queue_status
                                : null;
                            const queueDetails = appointment.queue_number
                                ? `#${appointment.queue_number}${queueStatus ? ` · ${queueStatus.charAt(0).toUpperCase()}${queueStatus.slice(1)}` : ''}`
                                : '—';
                            const notes = appointment.rejection_reason
                                ? `Rejection reason: ${appointment.rejection_reason}`
                                : appointment.notes || '—';
                            const actions = [];
                            if (status === 'pending') {
                                actions.push(
                                    `<button class="appointment-action appointment-action-edit" type="button" onclick="app.decideAppointment(${Number(appointment.id)}, 'approved')"><i class="fas fa-check" aria-hidden="true"></i><span>Approve</span></button>`,
                                    `<button class="appointment-action appointment-action-cancel" type="button" onclick="app.decideAppointment(${Number(appointment.id)}, 'rejected')"><i class="fas fa-xmark" aria-hidden="true"></i><span>Reject</span></button>`
                                );
                            }
                            if (['approved', 'completed'].includes(status)) {
                                actions.push(appointment.has_medical_record
                                    ? `<button class="appointment-action appointment-action-record" type="button" onclick="app.editMedicalRecordForAppointment(${Number(appointment.id)}, ${Number(appointment.patient_id)})"><i class="fas fa-pen" aria-hidden="true"></i><span>Edit record</span></button>`
                                    : `<button class="appointment-action appointment-action-record" type="button" onclick="app.showAddMedicalRecordModal(${Number(appointment.id)}, ${Number(appointment.patient_id)})"><i class="fas fa-notes-medical" aria-hidden="true"></i><span>Add record</span></button>`);
                            }
                            const actionsMarkup = actions.length
                                ? `<div class="appointment-actions">${actions.join('')}</div>`
                                : '—';
                            return `
                                <tr>
                                    <td data-label="Date &amp; time">
                                        <span class="appointment-date-value">${formatDate(appointment.appointment_date)}</span>
                                        <span class="appointment-time-value">${formatTime(appointment.appointment_time)}</span>
                                        <span class="appointment-id-value">#${components.escapeHtml(appointment.id)}</span>
                                    </td>
                                    <td data-label="Patient"><span class="appointment-person-name">${components.escapeHtml(patientName)}</span></td>
                                    <td data-label="Status"><span class="appointment-status-badge status-${status}">${statusLabel}</span></td>
                                    <td data-label="Queue"><span class="appointment-queue-value">${components.escapeHtml(queueDetails)}</span></td>
                                    <td data-label="Notes"><span class="appointment-notes-value" title="${components.escapeHtml(notes)}">${components.escapeHtml(notes)}</span></td>
                                    <td class="appointment-actions-cell" data-label="Actions">${actionsMarkup}</td>
                                </tr>
                            `;
                        }).join('')}
                    </tbody>
                </table>
            </div>
        `;
    },

    renderAdminAppointments(appointments) {
        const statusOptions = [
            ['pending', 'Pending'],
            ['approved', 'Approved'],
            ['rejected', 'Rejected'],
            ['completed', 'Completed'],
            ['cancelled', 'Cancelled'],
        ];
        const appointmentsMarkup = this.renderAdminAppointmentResults(appointments, appointments.length);

        setTimeout(() => {
            const searchInput = document.getElementById('appointmentSearch');
            const statusFilter = document.getElementById('appointmentStatusFilter');
            const dateFilter = document.getElementById('appointmentDateFilter');
            const clearButton = document.getElementById('clearAppointmentFilters');
            const results = document.getElementById('appointmentResults');
            if (!searchInput || !statusFilter || !dateFilter || !clearButton || !results) return;

            const updateResults = () => {
                const searchText = searchInput.value.trim().toLowerCase();
                const selectedStatus = statusFilter.value;
                const selectedDate = dateFilter.value;
                const filteredAppointments = appointments.filter((appointment) => {
                    const appointmentDate = String(appointment.appointment_date || '').slice(0, 10);
                    const patientName = `${appointment.patient_first_name || ''} ${appointment.patient_last_name || ''}`;
                    const doctorName = `${appointment.doctor_first_name || ''} ${appointment.doctor_last_name || ''}`;
                    const searchableText = [
                        appointment.id,
                        patientName,
                        doctorName,
                        appointment.appointment_date,
                        appointment.appointment_time,
                        appointment.status,
                        appointment.queue_number,
                        appointment.queue_status,
                        appointment.notes,
                        appointment.rejection_reason,
                    ].join(' ').toLowerCase();

                    return (!searchText || searchableText.includes(searchText)) &&
                        (!selectedStatus || appointment.status === selectedStatus) &&
                        (!selectedDate || appointmentDate === selectedDate);
                });
                results.innerHTML = this.renderAdminAppointmentResults(filteredAppointments, appointments.length);
            };

            searchInput.addEventListener('input', updateResults);
            statusFilter.addEventListener('change', updateResults);
            dateFilter.addEventListener('change', updateResults);
            clearButton.addEventListener('click', () => {
                searchInput.value = '';
                statusFilter.value = '';
                dateFilter.value = '';
                updateResults();
                searchInput.focus();
            });
        }, 0);

        return `
            <section class="appointment-management" aria-labelledby="appointment-management-heading">
                <header class="appointment-management-header">
                    <div>
                        <p class="appointment-eyebrow">CLINIC OPERATIONS</p>
                        <h2 id="appointment-management-heading">Appointment management</h2>
                        <p>Review appointment details, update requests, and manage the clinic schedule.</p>
                    </div>
                    <button class="btn-add appointment-book-button" type="button" onclick="app.showBookAppointmentModal()">
                        <i class="fas fa-plus" aria-hidden="true"></i> Book new appointment
                    </button>
                </header>
                <section class="appointment-toolbar" aria-label="Search and filter appointments">
                    <label class="appointment-search-field" for="appointmentSearch">
                        <i class="fas fa-search" aria-hidden="true"></i>
                        <input id="appointmentSearch" type="search" aria-label="Search appointments" placeholder="Search patient, doctor, ID, or notes" autocomplete="off">
                    </label>
                    <label class="appointment-filter-field" for="appointmentStatusFilter">
                        <span>Status</span>
                        <select id="appointmentStatusFilter">
                            <option value="">All statuses</option>
                            ${statusOptions.map(([value, label]) => `<option value="${value}">${label}</option>`).join('')}
                        </select>
                    </label>
                    <label class="appointment-filter-field" for="appointmentDateFilter">
                        <span>Appointment date</span>
                        <input id="appointmentDateFilter" type="date">
                    </label>
                    <button id="clearAppointmentFilters" class="appointment-clear-filters" type="button">
                        <i class="fas fa-rotate-left" aria-hidden="true"></i> Clear filters
                    </button>
                </section>
                <div id="appointmentResults" class="appointment-results" aria-live="polite" aria-relevant="all">
                    ${appointmentsMarkup}
                </div>
            </section>
        `;
    },

    renderAdminAppointmentResults(appointments, totalAppointments) {
        if (totalAppointments === 0) {
            return `
                <div class="appointment-empty-state">
                    <span class="appointment-empty-icon"><i class="fas fa-calendar-xmark" aria-hidden="true"></i></span>
                    <h3>No appointments yet</h3>
                    <p>Appointments will appear here when patients book a visit.</p>
                </div>
            `;
        }
        if (appointments.length === 0) {
            return `
                <div class="appointment-empty-state appointment-no-results">
                    <span class="appointment-empty-icon"><i class="fas fa-magnifying-glass" aria-hidden="true"></i></span>
                    <h3>No matching appointments</h3>
                    <p>Try changing your search terms or filters.</p>
                </div>
            `;
        }

        const statusLabels = {
            pending: 'Pending',
            approved: 'Approved',
            rejected: 'Rejected',
            completed: 'Completed',
            cancelled: 'Cancelled',
        };
        const formatDate = (value) => {
            const dateValue = String(value || '').slice(0, 10);
            const date = new Date(`${dateValue}T00:00:00`);
            return Number.isNaN(date.getTime())
                ? components.escapeHtml(dateValue || '—')
                : components.escapeHtml(date.toLocaleDateString(undefined, {
                    year: 'numeric',
                    month: 'short',
                    day: 'numeric',
                }));
        };
        const formatTime = (value) => {
            const [hours, minutes] = String(value || '').slice(0, 5).split(':').map(Number);
            if (!Number.isInteger(hours) || !Number.isInteger(minutes)) return components.escapeHtml(value || '—');
            const hour = hours % 12 || 12;
            return `${hour}:${String(minutes).padStart(2, '0')} ${hours >= 12 ? 'PM' : 'AM'}`;
        };

        return `
            <p class="appointment-results-summary" role="status">
                Showing <strong>${appointments.length}</strong> of <strong>${totalAppointments}</strong> appointments
            </p>
            <div class="appointment-table-wrap">
                <table class="appointment-table">
                    <caption class="appointment-table-caption">Appointment records and administrative actions</caption>
                    <thead>
                        <tr>
                            <th scope="col">Date &amp; time</th>
                            <th scope="col">Patient</th>
                            <th scope="col">Doctor</th>
                            <th scope="col">Status</th>
                            <th scope="col">Queue</th>
                            <th scope="col">Notes</th>
                            <th scope="col">Actions</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${appointments.map((appointment) => {
                            const id = Number(appointment.id);
                            const patientName = `${appointment.patient_first_name || ''} ${appointment.patient_last_name || ''}`.trim() || 'Unknown patient';
                            const doctorName = `${appointment.doctor_first_name || ''} ${appointment.doctor_last_name || ''}`.trim() || 'Unknown doctor';
                            const status = Object.prototype.hasOwnProperty.call(statusLabels, appointment.status)
                                ? appointment.status
                                : 'unknown';
                            const statusLabel = statusLabels[status] || 'Unknown';
                            const notes = appointment.rejection_reason
                                ? `Rejection reason: ${appointment.rejection_reason}`
                                : appointment.notes || '—';
                            const queueDetails = appointment.queue_number
                                ? `#${appointment.queue_number}${appointment.queue_status ? ` · ${String(appointment.queue_status).replace(/^\w/, (letter) => letter.toUpperCase())}` : ''}`
                                : '—';
                            const actions = [
                                `<button class="appointment-action appointment-action-edit" type="button" onclick="app.editAppointment(${id})"><i class="fas fa-pen" aria-hidden="true"></i><span>Edit</span></button>`,
                            ];
                            if (['pending', 'approved'].includes(appointment.status)) {
                                actions.push(`<button class="appointment-action appointment-action-cancel" type="button" onclick="app.cancelAppointment(${id})"><i class="fas fa-ban" aria-hidden="true"></i><span>Cancel</span></button>`);
                            }
                            return `
                                <tr>
                                    <td data-label="Date &amp; time">
                                        <span class="appointment-date-value">${formatDate(appointment.appointment_date)}</span>
                                        <span class="appointment-time-value">${formatTime(appointment.appointment_time)}</span>
                                        <span class="appointment-id-value">#${components.escapeHtml(appointment.id)}</span>
                                    </td>
                                    <td data-label="Patient"><span class="appointment-person-name">${components.escapeHtml(patientName)}</span></td>
                                    <td data-label="Doctor"><span class="appointment-person-name">${components.escapeHtml(doctorName)}</span></td>
                                    <td data-label="Status"><span class="appointment-status-badge status-${status}">${statusLabel}</span></td>
                                    <td data-label="Queue"><span class="appointment-queue-value">${components.escapeHtml(queueDetails)}</span></td>
                                    <td data-label="Notes"><span class="appointment-notes-value" title="${components.escapeHtml(notes)}">${components.escapeHtml(notes)}</span></td>
                                    <td class="appointment-actions-cell" data-label="Actions"><div class="appointment-actions">${actions.join('')}</div></td>
                                </tr>
                            `;
                        }).join('')}
                    </tbody>
                </table>
            </div>
        `;
    },

    async showBookAppointmentModal() {
        const doctors = (await api.getDoctors()).filter((doctor) => doctor.is_active !== false);
        const patients = window.currentUser.role === 'admin' ? await api.getPatients() : [];
        const doctorOptions = doctors.map(d => `<option value="${d.id}">Dr. ${components.escapeHtml(d.first_name)} ${components.escapeHtml(d.last_name)} - ${components.escapeHtml(d.specialization)}</option>`).join('');
        const patientOptions = window.currentUser.role === 'admin' ? patients.map(p => `<option value="${p.id}">${components.escapeHtml(p.first_name)} ${components.escapeHtml(p.last_name)}</option>`).join('') : '';
        const now = new Date();
        const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

        const content = `
            <div class="appointment-booking-form">
                <div class="appointment-form-intro">
                    <span><i class="fas fa-calendar-check" aria-hidden="true"></i></span>
                    <p>Select a doctor and date to see available appointment times.</p>
                </div>
                ${window.currentUser.role === 'admin' ? `<div class="form-group appointment-patient-field"><label for="patient_id">Patient</label><select id="patient_id" required>${patientOptions}</select></div>` : ''}
                <div class="appointment-booking-grid">
                    <div class="form-group appointment-doctor-field"><label for="doctor_id">Doctor</label><select id="doctor_id" required><option value="">Select a doctor</option>${doctorOptions}</select></div>
                    <div class="form-group"><label for="appointment_date">Date</label><input type="date" id="appointment_date" min="${today}" required></div>
                    <div class="form-group">
                        <label for="appointment_time">Available time</label>
                        <select id="appointment_time" aria-describedby="availability_message" required disabled><option value="">Choose a doctor and date first</option></select>
                        <small id="availability_message" role="status">Choose a doctor and date to see available times.</small>
                    </div>
                </div>
                <div class="form-group appointment-notes-field">
                    <label for="notes">Notes <span>(optional)</span></label>
                    <textarea id="notes" rows="3" placeholder="Share anything the clinic should know"></textarea>
                </div>
            </div>
        `;

        components.showModal('Book an appointment', content, async () => {
            const appointmentTime = document.getElementById('appointment_time').value;
            const doctorId = document.getElementById('doctor_id').value;
            const appointmentDate = document.getElementById('appointment_date').value;
            if (!appointmentTime) {
                alert('Please select an available appointment time.');
                return false;
            }
            const doctorName = document.getElementById('doctor_id').selectedOptions[0].textContent;
            if (!window.confirm(`Submit appointment request?\n\n${doctorName}\n${appointmentDate} at ${appointmentTime}\n\nThe appointment will remain pending until the doctor reviews it.`)) {
                return false;
            }
            const data = {
                doctor_id: doctorId,
                appointment_date: appointmentDate,
                appointment_time: appointmentTime,
                notes: document.getElementById('notes').value,
            };
            if (window.currentUser.role === 'admin') {
                data.patient_id = document.getElementById('patient_id').value;
            }
            try {
                const result = await api.createAppointment(data);
                alert(`Appointment request submitted successfully. Status: ${result.status || 'pending'}.`);
            } catch (error) {
                await loadAvailability();
                throw error;
            }
            app.loadView('appointments');
        }, 'Request appointment');

        const doctorSelect = document.getElementById('doctor_id');
        const dateInput = document.getElementById('appointment_date');
        const timeSelect = document.getElementById('appointment_time');
        const message = document.getElementById('availability_message');
        let availabilityRequest = 0;

        const loadAvailability = async () => {
            const requestId = ++availabilityRequest;
            const doctorId = doctorSelect.value;
            const date = dateInput.value;
            timeSelect.replaceChildren();

            if (!doctorId || !date) {
                timeSelect.disabled = true;
                timeSelect.add(new Option('Choose a doctor and date first', ''));
                message.textContent = 'Choose a doctor and date to see available times.';
                return;
            }

            timeSelect.disabled = true;
            timeSelect.add(new Option('Loading available times...', ''));
            message.textContent = 'Checking availability...';
            try {
                const availability = await api.getAppointmentAvailability(doctorId, date);
                if (requestId !== availabilityRequest) return;
                timeSelect.replaceChildren();
                if (availability.available_slots.length === 0) {
                    timeSelect.add(new Option('No available times', ''));
                    message.textContent = 'No appointment times are available for this doctor and date.';
                    return;
                }

                timeSelect.add(new Option('Select a time', ''));
                availability.available_slots.forEach((time) => {
                    timeSelect.add(new Option(time, time));
                });
                timeSelect.disabled = false;
                message.textContent = `${availability.slot_duration_minutes}-minute appointment slots.`;
            } catch (error) {
                if (requestId !== availabilityRequest) return;
                timeSelect.replaceChildren(new Option('Availability unavailable', ''));
                message.textContent = error.message;
            }
        };

        doctorSelect.addEventListener('change', loadAvailability);
        dateInput.addEventListener('change', loadAvailability);
    },

    async editAppointment(id) {
        try {
            const appointment = await api.getAppointmentById(id);
            if (!appointment) {
                alert('Appointment not found');
                return;
            }

            const doctors = await api.getDoctors();
            const patients = window.currentUser.role === 'admin' ? await api.getPatients() : [];

            const doctorOptions = doctors.map(d => {
                const selected = d.id == appointment.doctor_id ? 'selected' : '';
                return `<option value="${d.id}" ${selected}>Dr. ${components.escapeHtml(d.first_name)} ${components.escapeHtml(d.last_name)} - ${components.escapeHtml(d.specialization)}</option>`;
            }).join('');

            const patientOptions = patients.map(p => {
                const selected = p.id == appointment.patient_id ? 'selected' : '';
                return `<option value="${p.id}" ${selected}>${components.escapeHtml(p.first_name)} ${components.escapeHtml(p.last_name)}</option>`;
            }).join('');

            const apptDate = appointment.appointment_date ? String(appointment.appointment_date).split('T')[0] : '';
            const apptTime = appointment.appointment_time ? String(appointment.appointment_time).slice(0,5) : '';
            const status = appointment.status || 'pending';

            const content = `
                ${window.currentUser.role === 'admin' ? `<div class="form-group"><label>Patient</label><select id="appointment_patient_id">${patientOptions}</select></div>` : ''}
                <div class="form-group"><label>Doctor</label><select id="appointment_doctor_id">${doctorOptions}</select></div>
                <div class="form-group"><label>Date</label><input type="date" id="appointment_date" value="${apptDate}" required></div>
                <div class="form-group"><label>Time</label><input type="time" id="appointment_time" value="${apptTime}" required></div>
                <div class="form-group"><label>Status</label>
                    <select id="appointment_status">
                        <option value="pending" ${status === 'pending' ? 'selected' : ''}>pending</option>
                        <option value="approved" ${status === 'approved' ? 'selected' : ''}>approved</option>
                        <option value="rejected" ${status === 'rejected' ? 'selected' : ''}>rejected</option>
                        <option value="completed" ${status === 'completed' ? 'selected' : ''}>completed</option>
                        <option value="cancelled" ${status === 'cancelled' ? 'selected' : ''}>cancelled</option>
                    </select>
                </div>
                <div class="form-group"><label>Rejection Reason</label><textarea id="appointment_rejection_reason">${components.escapeHtml(appointment.rejection_reason)}</textarea></div>
                <div class="form-group"><label>Notes</label><textarea id="appointment_notes">${components.escapeHtml(appointment.notes)}</textarea></div>
            `;

            components.showModal('Edit Appointment', content, async () => {
                const data = {
                    doctor_id: document.getElementById('appointment_doctor_id').value,
                    appointment_date: document.getElementById('appointment_date').value,
                    appointment_time: document.getElementById('appointment_time').value,
                    status: document.getElementById('appointment_status').value,
                    notes: document.getElementById('appointment_notes').value,
                    rejection_reason: document.getElementById('appointment_rejection_reason').value,
                };
                if (window.currentUser.role === 'admin') {
                    data.patient_id = document.getElementById('appointment_patient_id').value;
                }
                if (!data.doctor_id || !data.appointment_date || !data.appointment_time || !data.status) {
                    alert('Please fill required fields');
                    return;
                }
                await api.updateAppointment(id, data);
                alert('Appointment updated');
                app.loadView('appointments');
            });
        } catch (error) {
            alert('Error editing appointment: ' + error.message);
        }
    },

    async showAddMedicalRecordModal(appointmentId, patientId) {
        if (window.currentUser.role !== 'doctor') {
            alert('Only doctors can add medical records.');
            return;
        }
        const content = `
            <div class="form-group"><label for="mr_diagnosis">Diagnosis</label><textarea id="mr_diagnosis" rows="2"></textarea></div>
            <div class="form-group"><label for="mr_prescription">Prescription</label><textarea id="mr_prescription" rows="2"></textarea></div>
            <div class="form-group"><label for="mr_consultation_notes">Consultation Notes</label><textarea id="mr_consultation_notes" rows="3"></textarea></div>
            <div class="form-group"><label for="mr_follow_up_date">Follow-up Date</label><input type="date" id="mr_follow_up_date"></div>
        `;
        components.showModal('Add Medical Record', content, async () => {
            await api.createMedicalRecord({
                appointment_id: appointmentId,
                patient_id: patientId,
                doctor_id: window.currentUser.doctorId,
                diagnosis: document.getElementById('mr_diagnosis').value,
                prescription: document.getElementById('mr_prescription').value,
                consultation_notes: document.getElementById('mr_consultation_notes').value,
                follow_up_date: document.getElementById('mr_follow_up_date').value || null,
            });
            alert('Medical record added successfully.');
            await this.loadView('appointments');
        });
    },

    async editMedicalRecordForAppointment(appointmentId, patientId) {
        if (window.currentUser.role !== 'doctor') {
            alert('Only doctors can edit medical records.');
            return;
        }
        try {
            const records = await api.getMedicalRecords(patientId);
            const record = records.find((item) => Number(item.appointment_id) === Number(appointmentId));
            if (!record) {
                alert('Medical record not found for this consultation.');
                return;
            }
            await this.editMedicalRecord(record.id);
        } catch (error) {
            alert(`Error loading medical record: ${error.message}`);
        }
    },

    async editMedicalRecord(id) {
        if (window.currentUser.role !== 'doctor') {
            alert('Only doctors can edit medical records.');
            return;
        }
        try {
            const record = await api.getMedicalRecordById(id);
            if (!record) {
                alert('Medical record not found');
                return;
            }
            const content = `
                <div class="form-group"><label for="mr_diagnosis">Diagnosis</label><textarea id="mr_diagnosis" rows="3">${components.escapeHtml(record.diagnosis || '')}</textarea></div>
                <div class="form-group"><label for="mr_prescription">Prescription</label><textarea id="mr_prescription" rows="3">${components.escapeHtml(record.prescription || '')}</textarea></div>
                <div class="form-group"><label for="mr_consultation_notes">Consultation Notes</label><textarea id="mr_consultation_notes" rows="3">${components.escapeHtml(record.consultation_notes || '')}</textarea></div>
                <div class="form-group"><label for="mr_follow_up_date">Follow-up Date</label><input type="date" id="mr_follow_up_date" value="${record.follow_up_date ? String(record.follow_up_date).split('T')[0] : ''}"></div>
            `;
            components.showModal('Edit Medical Record', content, async () => {
                const data = {
                    diagnosis: document.getElementById('mr_diagnosis').value,
                    prescription: document.getElementById('mr_prescription').value,
                    consultation_notes: document.getElementById('mr_consultation_notes').value,
                    follow_up_date: document.getElementById('mr_follow_up_date').value || null,
                };
                await api.updateMedicalRecord(id, data);
                alert('Medical record updated.');
                await this.loadView('appointments');
            });
        } catch (error) {
            alert('Error editing medical record: ' + error.message);
        }
    },

    async decideAppointment(id, decision) {
        if (decision === 'approved') {
            if (!window.confirm('Approve this appointment request?')) return;
            try {
                await api.decideAppointment(id, decision);
                alert('Appointment approved.');
                await this.loadView('appointments');
            } catch (error) {
                alert(`Could not approve appointment: ${error.message}`);
            }
            return;
        }

        const content = `
            <div class="form-group">
                <label for="rejection_reason">Reason for rejection*</label>
                <textarea id="rejection_reason" rows="4" required></textarea>
            </div>
        `;
        components.showModal('Reject Appointment', content, async () => {
            const reason = document.getElementById('rejection_reason').value.trim();
            if (!reason) {
                alert('Please provide a reason for rejecting this appointment.');
                return false;
            }
            await api.decideAppointment(id, 'rejected', reason);
            alert('Appointment rejected.');
            await this.loadView('appointments');
        });
    },

    async cancelAppointment(id) {
        if (confirm('Cancel this appointment?')) {
            await api.deleteAppointment(id);
            alert('Appointment cancelled');
            app.loadView('appointments');
        }
    }
};
