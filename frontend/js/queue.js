const queueMethods = {
    async renderQueue(viewLoadId) {
        try {
            const isAdmin = window.currentUser.role === 'admin';
            const doctors = isAdmin
                ? (await api.getDoctors()).filter((doctor) => doctor.is_active !== false)
                : [];
            const now = new Date();
            const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
            const initialDoctorId = isAdmin ? doctors[0]?.id : null;
            const queue = isAdmin && !initialDoctorId
                ? []
                : await api.getQueue(today, initialDoctorId);
            const doctorOptions = doctors.map((doctor, index) => `
                <option value="${Number(doctor.id)}" ${index === 0 ? 'selected' : ''}>
                    Dr. ${components.escapeHtml(doctor.first_name)} ${components.escapeHtml(doctor.last_name)}
                </option>
            `).join('');

            if (this.viewLoadId === viewLoadId) {
                this.queueRefreshTimer = setTimeout(() => {
                    if (this.viewLoadId !== viewLoadId) return;
                    if (!document.getElementById('queueDisplay')) return;
                    document.getElementById('queueDate')?.addEventListener('change', () => this.refreshQueueDisplay());
                    document.getElementById('queueDoctor')?.addEventListener('change', () => this.refreshQueueDisplay());
                    this.queueRefreshTimer = setInterval(() => this.refreshQueueDisplay(), 10000);
                }, 0);
            }

            return `
                <section class="queue-page">
                    <header class="queue-page-heading">
                        <div>
                            <p class="patient-eyebrow">LIVE PATIENT FLOW</p>
                            <h2>Patient queue</h2>
                            <p>Queue numbers are shared across the clinic and reset each date. Status refreshes every 10 seconds.</p>
                        </div>
                        <span class="queue-heading-icon"><i class="fas fa-users" aria-hidden="true"></i></span>
                    </header>
                    <div class="queue-filter-panel">
                        ${isAdmin ? `
                            <label class="queue-field"><span>Doctor</span>
                                <select id="queueDoctor">${doctorOptions || '<option value="">No active doctors</option>'}</select>
                            </label>
                        ` : ''}
                        <label class="queue-field"><span>Queue date</span><input id="queueDate" type="date" value="${today}" required></label>
                    </div>
                    <div id="queueDisplay">${this.renderQueueDisplay(queue, today)}</div>
                </section>
            `;
        } catch (error) {
            return `<div class="error">Error loading patient queue: ${components.escapeHtml(error.message)}</div>`;
        }
    },

    async renderPatientQueue(viewLoadId) {
        try {
            const queue = await api.getMyQueue();
            if (this.viewLoadId === viewLoadId) {
                this.queueRefreshTimer = setTimeout(() => {
                    if (this.viewLoadId !== viewLoadId) return;
                    if (!document.getElementById('myQueueDisplay')) return;
                    this.queueRefreshTimer = setInterval(() => this.refreshPatientQueue(), 10000);
                }, 0);
            }

            return `
                <section class="queue-page">
                    <header class="queue-page-heading">
                        <div>
                            <p class="patient-eyebrow">YOUR APPOINTMENT STATUS</p>
                            <h2>My queue</h2>
                            <p>Your queue number, progress, and currently serving number update every 10 seconds.</p>
                        </div>
                        <span class="queue-heading-icon"><i class="fas fa-ticket" aria-hidden="true"></i></span>
                    </header>
                    <div id="myQueueDisplay">${this.renderPatientQueueDisplay(queue)}</div>
                </section>
            `;
        } catch (error) {
            return `<div class="error">Error loading your queue: ${components.escapeHtml(error.message)}</div>`;
        }
    },

    renderPatientQueueDisplay(queue) {
        if (!queue.length) {
            return `
                <section class="queue-list-section">
                    <p class="queue-empty-state">No approved appointment has a queue number yet. Your doctor assigns one when approving your appointment.</p>
                </section>
            `;
        }

        const now = new Date();
        const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
        return `
            <section class="queue-list-section">
                <h3>Your appointments</h3>
                <div class="patient-queue-list">
                    ${queue.map((entry) => {
                        const appointmentDate = String(entry.appointment_date).slice(0, 10);
                        const isToday = appointmentDate === today;
                        const currentServing = isToday && entry.current_serving_number
                            ? `Q${String(Number(entry.current_serving_number)).padStart(3, '0')}`
                            : appointmentDate < today ? 'Queue closed' : 'Not started';
                        const queueUpdate = entry.queue_status === 'waiting'
                            ? (isToday
                                ? `${Number(entry.patients_waiting_ahead)} patients ahead`
                                : appointmentDate < today ? 'Queue closed' : 'Available on appointment date')
                            : entry.queue_status === 'serving'
                                ? 'You are being served'
                                : entry.queue_status === 'completed'
                                    ? 'Consultation completed'
                                    : entry.queue_status === 'skipped'
                                        ? 'Queue closed for this date'
                                        : 'Appointment cancelled';
                        const appointmentTime = components.escapeHtml(String(entry.appointment_time || '').slice(0, 5));
                        const doctorName = `Dr. ${components.escapeHtml(entry.doctor_first_name)} ${components.escapeHtml(entry.doctor_last_name)}`;
                        const specialization = entry.specialization
                            ? ` · ${components.escapeHtml(entry.specialization)}`
                            : '';
                        const status = entry.queue_status.charAt(0).toUpperCase() + entry.queue_status.slice(1);
                        return `
                            <article class="patient-queue-card">
                                <div class="patient-queue-card-heading">
                                    <div>
                                        <strong>${doctorName}</strong>
                                        <small>${specialization}</small>
                                    </div>
                                    <span class="queue-status queue-status-${entry.queue_status}">${status}</span>
                                </div>
                                <div class="patient-queue-details">
                                    <span><small>Queue number</small><strong class="queue-number">Q${String(Number(entry.queue_number)).padStart(3, '0')}</strong></span>
                                    <span><small>Appointment</small><strong>${components.escapeHtml(appointmentDate)} · ${appointmentTime}</strong></span>
                                    <span><small>Currently serving</small><strong>${components.escapeHtml(currentServing)}</strong></span>
                                    <span><small>Queue update</small><strong>${components.escapeHtml(queueUpdate)}</strong></span>
                                </div>
                            </article>
                        `;
                    }).join('')}
                </div>
            </section>
        `;
    },

    async refreshPatientQueue() {
        const display = document.getElementById('myQueueDisplay');
        if (!display) return;
        try {
            const queue = await api.getMyQueue();
            display.innerHTML = this.renderPatientQueueDisplay(queue);
        } catch (error) {
            display.innerHTML = `<div class="error">Error refreshing your queue: ${components.escapeHtml(error.message)}</div>`;
        }
    },

    renderQueueDisplay(queue, selectedDate) {
        const serving = queue.find((entry) => entry.queue_status === 'serving');
        const waiting = queue.filter((entry) => entry.queue_status === 'waiting');
        const history = queue.filter((entry) =>
            ['completed', 'skipped', 'cancelled'].includes(entry.queue_status)
        );
        const canUpdate = selectedDate === (() => {
            const date = new Date();
            return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
        })();
        const formatNumber = (entry) => `Q${String(Number(entry.queue_number)).padStart(3, '0')}`;
        const renderEntry = (entry, allowServing) => {
            const patientName = `${components.escapeHtml(entry.patient_first_name)} ${components.escapeHtml(entry.patient_last_name)}`;
            const appointmentTime = components.escapeHtml(String(entry.appointment_time || '').slice(0, 5));
            let actions = '';
            if (canUpdate && entry.queue_status === 'waiting') {
                actions = `
                    <button class="action-btn btn-edit" onclick="app.changeQueueStatus(${Number(entry.id)}, 'serving')" ${allowServing ? '' : 'disabled'}>Serve</button>
                    <button class="action-btn btn-delete" onclick="app.changeQueueStatus(${Number(entry.id)}, 'skipped')">Skip</button>
                    <button class="action-btn btn-delete" onclick="app.changeQueueStatus(${Number(entry.id)}, 'cancelled')">Cancel</button>
                `;
            } else if (canUpdate && entry.queue_status === 'serving') {
                actions = `
                    <button class="action-btn btn-edit" onclick="app.changeQueueStatus(${Number(entry.id)}, 'completed')">Complete</button>
                    <button class="action-btn btn-delete" onclick="app.changeQueueStatus(${Number(entry.id)}, 'skipped')">Skip</button>
                    <button class="action-btn btn-delete" onclick="app.changeQueueStatus(${Number(entry.id)}, 'cancelled')">Cancel</button>
                `;
            } else if (canUpdate && entry.queue_status === 'skipped') {
                actions = `
                    <button class="action-btn btn-edit" onclick="app.changeQueueStatus(${Number(entry.id)}, 'waiting')">Return to waiting</button>
                    <button class="action-btn btn-delete" onclick="app.changeQueueStatus(${Number(entry.id)}, 'cancelled')">Cancel</button>
                `;
            }
            const status = entry.queue_status.charAt(0).toUpperCase() + entry.queue_status.slice(1);
            return `
                <article class="queue-entry">
                    <strong class="queue-number">${formatNumber(entry)}</strong>
                    <span class="queue-patient">
                        <strong>${patientName}</strong>
                        <small>${appointmentTime}</small>
                    </span>
                    <span class="queue-status queue-status-${entry.queue_status}">${status}</span>
                    <span class="queue-actions">${actions}</span>
                </article>
            `;
        };
        const servingName = serving
            ? `${components.escapeHtml(serving.patient_first_name)} ${components.escapeHtml(serving.patient_last_name)}`
            : '';

        return `
            <section class="queue-current-serving">
                <div>
                    <span class="queue-section-label">CURRENTLY SERVING</span>
                    ${serving
                        ? `<h3>${formatNumber(serving)} · ${servingName}</h3><p>${components.escapeHtml(String(serving.appointment_time || '').slice(0, 5))}</p>`
                        : '<h3>No patient is being served</h3><p>Start serving a waiting patient to show them here.</p>'}
                    ${serving && canUpdate ? `
                        <div class="queue-actions queue-current-serving-actions">
                            <button class="action-btn btn-edit" onclick="app.changeQueueStatus(${Number(serving.id)}, 'completed')">Complete</button>
                            <button class="action-btn btn-delete" onclick="app.changeQueueStatus(${Number(serving.id)}, 'skipped')">Skip</button>
                            <button class="action-btn btn-delete" onclick="app.changeQueueStatus(${Number(serving.id)}, 'cancelled')">Cancel</button>
                        </div>
                    ` : ''}
                </div>
                <i class="fas fa-user-doctor" aria-hidden="true"></i>
            </section>
            <section class="queue-list-section">
                <h3>Waiting (${waiting.length})</h3>
                <div class="queue-entry-list">
                    ${waiting.length
                        ? waiting.map((entry) => renderEntry(entry, !serving)).join('')
                        : '<p class="queue-empty-state">No patients are waiting for this date.</p>'}
                </div>
            </section>
            <section class="queue-list-section">
                <h3>Completed, skipped, and cancelled</h3>
                <div class="queue-entry-list">
                    ${history.length
                        ? history.map((entry) => renderEntry(entry, false)).join('')
                        : '<p class="queue-empty-state">No completed, skipped, or cancelled patients.</p>'}
                </div>
            </section>
        `;
    },

    async refreshQueueDisplay() {
        const display = document.getElementById('queueDisplay');
        const dateInput = document.getElementById('queueDate');
        if (!display || !dateInput) return;

        const doctorId = window.currentUser.role === 'admin'
            ? document.getElementById('queueDoctor')?.value
            : null;
        if (window.currentUser.role === 'admin' && !doctorId) {
            display.innerHTML = '<p class="queue-empty-state">Select a doctor to view their queue.</p>';
            return;
        }

        try {
            const queue = await api.getQueue(dateInput.value, doctorId);
            display.innerHTML = this.renderQueueDisplay(queue, dateInput.value);
        } catch (error) {
            display.innerHTML = `<div class="error">Error refreshing queue: ${components.escapeHtml(error.message)}</div>`;
        }
    },

    async changeQueueStatus(appointmentId, status) {
        const data = { status };
        if (window.currentUser.role === 'admin') {
            data.doctor_id = document.getElementById('queueDoctor').value;
        }
        try {
            await api.updateQueueStatus(appointmentId, data);
            await this.refreshQueueDisplay();
        } catch (error) {
            alert(`Could not update queue status: ${error.message}`);
        }
    },

};
