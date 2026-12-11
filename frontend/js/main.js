const app = Object.assign({
    async loadView(view) {
        this.viewLoadId = (this.viewLoadId || 0) + 1;
        const viewLoadId = this.viewLoadId;
        if (this.queueRefreshTimer) {
            clearInterval(this.queueRefreshTimer);
            this.queueRefreshTimer = null;
        }
        if (this.dashboardRefreshTimer) {
            clearInterval(this.dashboardRefreshTimer);
            this.dashboardRefreshTimer = null;
        }
        if (this.notificationRefreshTimer) {
            clearInterval(this.notificationRefreshTimer);
            this.notificationRefreshTimer = null;
        }
        const container = document.getElementById('viewContainer');
        try {
            switch(view) {
                case 'dashboard':
                    if (window.currentUser.role === 'admin') {
                        const dashboard = await adminView.renderDashboard();
                        if (this.viewLoadId === viewLoadId) {
                            container.innerHTML = dashboard;
                            this.dashboardRefreshTimer = setInterval(() => this.loadView('dashboard'), 60000);
                        }
                    } else if (window.currentUser.role === 'doctor') {
                        container.innerHTML = await doctorView.renderDashboard();
                    } else {
                        const patientDashboard = await patientView.renderDashboard();
                        if (this.viewLoadId === viewLoadId) {
                            container.innerHTML = patientDashboard;
                            patientView.bindNotifications();
                            if (document.getElementById('patientNotificationPanel')) {
                                this.notificationRefreshTimer = setInterval(
                                    () => patientView.refreshNotifications(),
                                    15000
                                );
                            }
                        }
                    }
                    break;
                case 'patients':
                    if (window.currentUser.role === 'admin') {
                        container.innerHTML = await adminView.renderPatients();
                    }
                    break;
                case 'doctors':
                    if (window.currentUser.role === 'admin') {
                        container.innerHTML = await adminView.renderDoctors();
                    }
                    break;
                case 'reports':
                    if (window.currentUser.role === 'admin') {
                        container.innerHTML = await adminView.renderReports();
                    } else if (window.currentUser.role === 'doctor') {
                        container.innerHTML = await doctorReportView.renderReports();
                    }
                    break;
                case 'appointments':
                    if (window.currentUser.role === 'admin') {
                        container.innerHTML = `
                            <div class="appointments-loading" role="status">
                                <span class="appointments-loading-spinner" aria-hidden="true"></span>
                                <span>Loading appointments...</span>
                            </div>
                        `;
                    }
                    const appointmentsView = await this.renderAppointments();
                    if (this.viewLoadId === viewLoadId) {
                        container.innerHTML = appointmentsView;
                    }
                    break;
                case 'queue':
                    if (window.currentUser.role === 'patient') {
                        const patientQueueView = await this.renderPatientQueue(viewLoadId);
                        if (this.viewLoadId === viewLoadId) {
                            container.innerHTML = patientQueueView;
                        }
                    } else if (['admin', 'doctor'].includes(window.currentUser.role)) {
                        const queueView = await this.renderQueue(viewLoadId);
                        if (this.viewLoadId === viewLoadId) {
                            container.innerHTML = queueView;
                        }
                    }
                    break;
                case 'schedule':
                    if (window.currentUser.role === 'doctor') {
                        container.innerHTML = await this.renderDoctorSchedule();
                    }
                    break;
                case 'medical-records':
                    if (window.currentUser.role === 'patient') {
                        container.innerHTML = await this.renderMedicalRecords();
                    }
                    break;
                case 'settings':
                    container.innerHTML = await this.renderSettings(container);
                    break;
                default:
                    container.innerHTML = '<div>View not found</div>';
            }
        } catch (error) {
            container.innerHTML = `<div class="error">Error: ${components.escapeHtml(error.message)}</div>`;
        }
    },

    async navigateTo(view) {
        await this.loadView(view);
        const navItem = document.querySelector(`.nav-menu li[data-view="${view}"]`);
        if (navItem) {
            document.querySelectorAll('.nav-menu li').forEach((item) => item.classList.remove('active'));
            navItem.classList.add('active');
            document.getElementById('pageTitle').innerText = navItem.querySelector('span').innerText;
        }
    },

},
    settingsMethods,
    scheduleMethods,
    queueMethods,
    appointmentMethods,
    medicalRecordMethods
);

auth.init();
