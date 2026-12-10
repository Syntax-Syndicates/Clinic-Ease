// frontend/js/api.js
const API_BASE_URL_KEY = 'apiBaseUrl';

class API {
    constructor() {
        this.token = localStorage.getItem('token');
    }

    getBaseUrl() {
        const packagedBaseUrl = window.clinicEaseConfig && window.clinicEaseConfig.apiBaseUrl;
        const nativeDefaultBaseUrl = this.isNativeShell() ? 'http://192.168.1.17:3000/api' : '';
        return localStorage.getItem(API_BASE_URL_KEY) || packagedBaseUrl || nativeDefaultBaseUrl || '';
    }

    setBaseUrl(baseUrl) {
        const value = baseUrl.trim();
        if (!value) {
            localStorage.removeItem(API_BASE_URL_KEY);
            return;
        }

        let url;
        try {
            url = new URL(value);
        } catch (_) {
            throw new Error('Enter a valid server address, such as http://192.168.1.17:3000.');
        }

        if (!['http:', 'https:'].includes(url.protocol)
            || url.username
            || url.password
            || url.search
            || url.hash) {
            throw new Error('Enter an HTTP or HTTPS server address without credentials or query parameters.');
        }

        const path = url.pathname.replace(/\/+$/, '');
        const apiPath = /\/api$/i.test(path) ? path : `${path}/api`;
        localStorage.setItem(API_BASE_URL_KEY, `${url.origin}${apiPath}`);
    }

    isNativeShell() {
        const capacitorNative = window.Capacitor
            && typeof window.Capacitor.isNativePlatform === 'function'
            && window.Capacitor.isNativePlatform();
        return capacitorNative
            || ['file:', 'capacitor:'].includes(window.location.protocol)
            || /;\s*wv\)/i.test(navigator.userAgent);
    }

    setToken(token) {
        this.token = token;
        if (token) localStorage.setItem('token', token);
        else localStorage.removeItem('token');
    }

    getHeaders() {
        const headers = { 'Content-Type': 'application/json' };
        if (this.token) headers['Authorization'] = `Bearer ${this.token}`;
        return headers;
    }

    async request(endpoint, options = {}) {
        const baseUrl = this.getBaseUrl() || '/api';
        if (this.isNativeShell() && !this.getBaseUrl()) {
            throw new Error('Clinic server is not configured for this installation.');
        }

        const response = await fetch(`${baseUrl}${endpoint}`, {
            ...options,
            headers: this.getHeaders(),
        });

        const contentType = response.headers.get('content-type') || '';
        const text = await response.text();

        if (!response.ok) {
            let errorMessage = response.statusText || 'Request failed';
            if (contentType.includes('application/json')) {
                try {
                    const errorBody = JSON.parse(text);
                    errorMessage = errorBody.error || errorBody.message || text;
                } catch (_) {
                    errorMessage = text || errorMessage;
                }
            } else {
                errorMessage = text || errorMessage;
            }
            throw new Error(errorMessage.trim() || 'Request failed');
        }

        if (!contentType.includes('application/json')) {
            return null;
        }

        return text ? JSON.parse(text) : null;
    }

    testConnection() {
        return this.request('/health');
    }

    // Auth
    login(username, password) {
        return this.request('/auth/login', { method: 'POST', body: JSON.stringify({ username, password }) });
    }
    register(userData) {
        return this.request('/auth/register', { method: 'POST', body: JSON.stringify(userData) });
    }
    getProfile() {
        return this.request('/auth/me');
    }
    updateProfile(data) {
        return this.request('/auth/me', { method: 'PUT', body: JSON.stringify(data) });
    }
    updateDoctorUsername(username) {
        return this.request('/auth/username', { method: 'PUT', body: JSON.stringify({ username }) });
    }
    changePassword(currentPassword, newPassword) {
        return this.request('/auth/change-password', { method: 'PUT', body: JSON.stringify({ currentPassword, newPassword }) });
    }

    // Patients
    getPatients() { return this.request('/patients'); }
    getPatientDashboard() { return this.request('/patients/me/dashboard'); }
    getNotifications() { return this.request('/notifications'); }
    markNotificationRead(id) {
        return this.request(`/notifications/${encodeURIComponent(id)}/read`, { method: 'PATCH' });
    }
    getPatientById(id) { return this.request(`/patients/${id}`); }
    createPatient(data) { return this.request('/patients', { method: 'POST', body: JSON.stringify(data) }); }
    updatePatient(id, data) { return this.request(`/patients/${id}`, { method: 'PUT', body: JSON.stringify(data) }); }
    deletePatient(id) { return this.request(`/patients/${id}`, { method: 'DELETE' }); }

    // Doctors
    getDoctors() { return this.request('/doctors'); }
    getDoctorById(id) { return this.request(`/doctors/${id}`); }
    createDoctor(data) { return this.request('/doctors', { method: 'POST', body: JSON.stringify(data) }); }
    updateDoctor(id, data) { return this.request(`/doctors/${id}`, { method: 'PUT', body: JSON.stringify(data) }); }
    setDoctorActive(id, isActive) { return this.request(`/doctors/${id}/status`, { method: 'PATCH', body: JSON.stringify({ is_active: isActive }) }); }
    deleteDoctor(id) { return this.request(`/doctors/${id}`, { method: 'DELETE' }); }
    getDoctorSchedule() { return this.request('/doctors/me/schedule'); }
    updateDoctorSchedule(data) {
        return this.request('/doctors/me/schedule', { method: 'PUT', body: JSON.stringify(data) });
    }
    addDoctorUnavailableDate(date, reason) {
        return this.request('/doctors/me/unavailability', {
            method: 'POST',
            body: JSON.stringify({ date, reason }),
        });
    }
    deleteDoctorUnavailableDate(id) {
        return this.request(`/doctors/me/unavailability/${encodeURIComponent(id)}`, { method: 'DELETE' });
    }

    // Appointments
    getAppointments() { return this.request('/appointments'); }
    getAppointmentById(id) { return this.request(`/appointments/${id}`); }
    getMyQueue() { return this.request('/queue/me'); }
    getQueue(date, doctorId) {
        return this.request(`/queue?date=${encodeURIComponent(date)}&doctor_id=${encodeURIComponent(doctorId)}`);
    }
    updateQueueStatus(id, data) {
        return this.request(`/queue/${encodeURIComponent(id)}/status`, {
            method: 'PUT',
            body: JSON.stringify(data),
        });
    }
    getAppointmentAvailability(doctorId, date) {
        return this.request(`/appointments/availability?doctor_id=${encodeURIComponent(doctorId)}&date=${encodeURIComponent(date)}`);
    }
    createAppointment(data) { return this.request('/appointments', { method: 'POST', body: JSON.stringify(data) }); }
    updateAppointment(id, data) { return this.request(`/appointments/${id}`, { method: 'PUT', body: JSON.stringify(data) }); }
    deleteAppointment(id) { return this.request(`/appointments/${id}`, { method: 'DELETE' }); }
    decideAppointment(id, decision, rejectionReason = null) {
        return this.request(`/appointments/${id}/decision`, {
            method: 'POST',
            body: JSON.stringify({ decision, rejection_reason: rejectionReason }),
        });
    }

    // Medical Records
    getMedicalRecords(patientId) { return this.request(`/medical-records/${patientId}`); }
    getMedicalRecordById(id) { return this.request(`/medical-records/record/${id}`); }
    createMedicalRecord(data) { return this.request('/medical-records', { method: 'POST', body: JSON.stringify(data) }); }
    updateMedicalRecord(id, data) { return this.request(`/medical-records/${id}`, { method: 'PUT', body: JSON.stringify(data) }); }
    deleteMedicalRecord(id) { return this.request(`/medical-records/${id}`, { method: 'DELETE' }); }

    // Reports
    getAppointmentReport() { return this.request('/reports/appointments'); }
    getPatientReport() { return this.request('/reports/patients'); }
    getDoctorAppointmentReport(startDate, endDate) {
        const params = new URLSearchParams();
        if (startDate) params.set('start_date', startDate);
        if (endDate) params.set('end_date', endDate);
        const query = params.toString();
        return this.request(`/reports/doctor/appointments${query ? `?${query}` : ''}`);
    }
}

const api = new API();