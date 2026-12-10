const medicalRecordMethods = {
    async renderMedicalRecords() {
        try {
            let patientId = window.currentUser.patientId;
            if (window.currentUser.role === 'admin') {
                const patients = await api.getPatients();
                if (patients.length > 0) patientId = patients[0].id;
            }
            if (!patientId) return '<div>No patient records found</div>';

            const records = await api.getMedicalRecords(patientId);
            const isAdmin = window.currentUser.role === 'admin';
            const formatDate = (value) => {
                if (!value) return '—';
                const dateValue = String(value).slice(0, 10);
                const date = new Date(`${dateValue}T00:00:00`);
                return Number.isNaN(date.getTime())
                    ? components.escapeHtml(dateValue)
                    : components.escapeHtml(date.toLocaleDateString(undefined, {
                        year: 'numeric',
                        month: 'short',
                        day: 'numeric',
                    }));
            };
            const mobileCards = records.length
                ? records.map((record) => {
                    const doctorName = `${record.doctor_first_name || ''} ${record.doctor_last_name || ''}`.trim();
                    const details = [
                        ['Diagnosis', record.diagnosis],
                        ['Prescription', record.prescription],
                        ['Consultation notes', record.consultation_notes],
                    ].filter(([, value]) => value);
                    return `
                        <article class="medical-record-card">
                            <header class="medical-record-card-header">
                                <div>
                                    <span>VISIT DATE</span>
                                    <h2>${formatDate(record.appointment_date)}</h2>
                                </div>
                                ${record.follow_up_date ? `<div class="medical-record-follow-up"><span>FOLLOW-UP</span><strong>${formatDate(record.follow_up_date)}</strong></div>` : ''}
                            </header>
                            <p class="medical-record-doctor"><i class="fas fa-user-doctor" aria-hidden="true"></i> ${doctorName ? `Dr. ${components.escapeHtml(doctorName)}` : 'Doctor not listed'}</p>
                            ${details.length
                                ? `<dl class="medical-record-details">${details.map(([label, value]) => `
                                    <div>
                                        <dt>${label}</dt>
                                        <dd>${components.escapeHtml(value)}</dd>
                                    </div>
                                `).join('')}</dl>`
                                : '<p class="medical-record-no-details">No clinical details were recorded.</p>'}
                            ${isAdmin ? `
                                <footer class="medical-record-card-actions">
                                    <button class="medical-record-edit-button" type="button" onclick="app.editMedicalRecord(${Number(record.id)})">
                                        <i class="fas fa-pen" aria-hidden="true"></i> Edit record
                                    </button>
                                </footer>
                            ` : ''}
                        </article>
                    `;
                }).join('')
                : '<p class="medical-record-empty">No medical records found.</p>';

            return `
                <div class="data-table medical-records-desktop">
                    ${components.renderTable(
                        ['appointment_date', 'doctor_first_name', 'diagnosis', 'prescription', 'consultation_notes', 'follow_up_date'],
                        records,
                        isAdmin ? (row) => `<button class="action-btn btn-edit" onclick="app.editMedicalRecord(${row.id})">Edit</button>` : null
                    )}
                </div>
                <section class="medical-record-mobile-list" aria-label="Medical records">
                    ${mobileCards}
                </section>
            `;
        } catch (error) {
            return `<div class="error">Error loading medical records: ${error.message}</div>`;
        }
    },

};
