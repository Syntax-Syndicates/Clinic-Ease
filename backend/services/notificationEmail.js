const escapeHtml = (value) => String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const subjects = {
    approved: 'Appointment approved',
    rejected: 'Appointment update',
    cancelled: 'Appointment cancelled',
    reminder: 'Appointment reminder',
};

const createEmail = (notification, from) => {
    const appointmentDate = String(notification.appointment_date || '');
    const appointmentTime = String(notification.appointment_time || '');
    const doctorName = String(notification.doctor_name || 'your doctor');
    const message = String(notification.message || '');
    const eventType = notification.event_type;
    if (!subjects[eventType]) {
        throw new TypeError(`Unsupported notification event type: ${eventType}`);
    }
    const safeTitle = escapeHtml(notification.title || subjects[eventType]);
    const safeDoctorName = escapeHtml(doctorName);
    const safeDate = escapeHtml(appointmentDate);
    const safeTime = escapeHtml(appointmentTime);
    const safeMessage = escapeHtml(message);

    return {
        from,
        to: notification.email,
        subject: `${subjects[eventType]} | ClinicEase`,
        text: [
            'ClinicEase',
            '',
            notification.title || subjects[eventType],
            message,
            '',
            `Doctor: ${doctorName}`,
            `Date: ${appointmentDate}`,
            `Time: ${appointmentTime}`,
            `Status: ${notification.appointment_status}`,
        ].join('\n'),
        html: `<!doctype html>
<html lang="en">
<body style="margin:0;padding:24px;background:#f3f7f8;font-family:Arial,sans-serif;color:#263648">
  <table role="presentation" style="max-width:600px;margin:0 auto;background:#fff;border-radius:12px;padding:28px">
    <tr><td>
      <p style="margin:0 0 20px;color:#128578;font-size:13px;font-weight:bold;letter-spacing:1px">CLINICEASE</p>
      <h1 style="margin:0 0 12px;font-size:22px">${safeTitle}</h1>
      <p style="line-height:1.6">${safeMessage}</p>
      <table role="presentation" style="width:100%;margin-top:20px;line-height:1.8">
        <tr><td><strong>Doctor</strong></td><td>${safeDoctorName}</td></tr>
        <tr><td><strong>Date</strong></td><td>${safeDate}</td></tr>
        <tr><td><strong>Time</strong></td><td>${safeTime}</td></tr>
        <tr><td><strong>Status</strong></td><td>${escapeHtml(notification.appointment_status)}</td></tr>
      </table>
      <p style="margin:24px 0 0;color:#64748b;font-size:12px">This is an automated message from ClinicEase. Please do not reply.</p>
    </td></tr>
  </table>
</body>
</html>`,
    };
};

module.exports = { createEmail, escapeHtml };
