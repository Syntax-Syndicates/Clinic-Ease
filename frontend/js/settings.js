const settingsMethods = {
    async renderSettings(container) {
        try {
            const profile = await api.getProfile();
            const isAdmin = profile.role === 'admin';
            const patient = profile.patient || {};

            const isPatient = profile.role === 'patient';
            const profileSection = isAdmin ? `
                <div class="settings-card">
                    <h2>Admin Account</h2>
                    <p>Admin accounts can change password here. Personal patient profile fields are managed by patients themselves.</p>
                </div>
            ` : isPatient ? `
                <div class="settings-card">
                    <h2>Profile Information</h2>
                    <div class="form-group"><label>First Name</label><input type="text" id="profile_first_name" value="${components.escapeHtml(patient.first_name)}"></div>
                    <div class="form-group"><label>Last Name</label><input type="text" id="profile_last_name" value="${components.escapeHtml(patient.last_name)}"></div>
                    <div class="form-group"><label>Date of Birth</label><input type="date" id="profile_date_of_birth" value="${patient.date_of_birth ? patient.date_of_birth.split('T')[0] : ''}"></div>
                    <div class="form-group"><label>Gender</label>
                        <select id="profile_gender">
                            <option value="">Select</option>
                            <option value="Male" ${patient.gender === 'Male' ? 'selected' : ''}>Male</option>
                            <option value="Female" ${patient.gender === 'Female' ? 'selected' : ''}>Female</option>
                        </select>
                    </div>
                    <div class="form-group"><label>Email</label><input type="email" id="profile_email" value="${components.escapeHtml(patient.email)}"></div>
                    <div class="form-group"><label>Contact Number</label><input type="text" id="profile_contact_number" value="${components.escapeHtml(patient.contact_number)}"></div>
                    <div class="form-group"><label>Address</label><textarea id="profile_address" rows="2">${components.escapeHtml(patient.address)}</textarea></div>
                    <div class="form-group"><label>Blood Type</label><input type="text" id="profile_blood_type" value="${components.escapeHtml(patient.blood_type)}"></div>
                    <div class="form-group"><label>Allergies</label><input type="text" id="profile_allergies" value="${components.escapeHtml(patient.allergies)}"></div>
                    <button class="btn-primary" id="saveProfileBtn">Save Profile</button>
                </div>
            ` : `
                <div class="settings-card">
                    <h2>Doctor Account</h2>
                    <p>Your doctor profile and contact information are managed by a clinic administrator.</p>
                    <div class="form-group"><label for="doctor_username">Login Username</label><input type="text" id="doctor_username" minlength="3" maxlength="100" value="${components.escapeHtml(profile.username)}" required></div>
                    <small>Usernames must be 3-100 characters with no spaces.</small>
                    <button class="btn-primary" id="saveDoctorUsernameBtn">Save Username</button>
                </div>
            `;

            const html = `
                <div class="settings-page">
                    <div class="settings-card">
                        <h1>Account Settings</h1>
                        <div class="form-group"><label>Username</label><input type="text" id="profile_username" disabled value="${components.escapeHtml(profile.username)}"></div>
                        <div class="form-group"><label>Role</label><input type="text" disabled value="${components.escapeHtml(profile.role)}"></div>
                    </div>
                    ${profileSection}
                    <div class="settings-card">
                        <h2>Change Password</h2>
                        <div class="form-group"><label>Current Password</label><input type="password" id="current_password"></div>
                        <div class="form-group"><label>New Password</label><input type="password" id="new_password"></div>
                        <div class="form-group"><label>Confirm New Password</label><input type="password" id="confirm_new_password"></div>
                        <button class="btn-primary" id="changePasswordBtn">Change Password</button>
                    </div>
                </div>
            `;

            setTimeout(() => {
                const saveDoctorUsernameBtn = document.getElementById('saveDoctorUsernameBtn');
                if (saveDoctorUsernameBtn) {
                    saveDoctorUsernameBtn.addEventListener('click', async () => {
                        try {
                            const username = document.getElementById('doctor_username').value.trim();
                            if (username.length < 3 || username.length > 100 || /\s/.test(username)) {
                                alert('Username must be 3-100 characters and contain no spaces.');
                                return;
                            }
                            const result = await api.updateDoctorUsername(username);
                            api.setToken(result.token);
                            window.currentUser.username = result.username;
                            localStorage.setItem('user', JSON.stringify(window.currentUser));
                            document.getElementById('profile_username').value = result.username;
                            document.getElementById('userInfo').innerHTML = `
                                <i class="fas fa-user-circle"></i> ${components.escapeHtml(result.username)}<br>
                                <small>Doctor</small>
                            `;
                            alert('Username updated successfully. Use it on your next login.');
                        } catch (error) {
                            alert(`Failed to update username: ${error.message}`);
                        }
                    });
                }

                const saveProfileBtn = document.getElementById('saveProfileBtn');
                if (saveProfileBtn) {
                    saveProfileBtn.addEventListener('click', async () => {
                        try {
                            const updateData = {
                                first_name: document.getElementById('profile_first_name').value,
                                last_name: document.getElementById('profile_last_name').value,
                                date_of_birth: document.getElementById('profile_date_of_birth').value || null,
                                gender: document.getElementById('profile_gender').value || null,
                                email: document.getElementById('profile_email').value || null,
                                contact_number: document.getElementById('profile_contact_number').value || null,
                                address: document.getElementById('profile_address').value || null,
                                blood_type: document.getElementById('profile_blood_type').value || null,
                                allergies: document.getElementById('profile_allergies').value || null,
                            };
                            await api.updateProfile(updateData);
                            alert('Profile updated successfully.');
                        } catch (error) {
                            alert('Failed to update profile: ' + error.message);
                        }
                    });
                }

                const changePasswordBtn = document.getElementById('changePasswordBtn');
                if (changePasswordBtn) {
                    changePasswordBtn.addEventListener('click', async () => {
                        try {
                            const currentPassword = document.getElementById('current_password').value;
                            const newPassword = document.getElementById('new_password').value;
                            const confirmPassword = document.getElementById('confirm_new_password').value;
                            if (newPassword !== confirmPassword) {
                                alert('New password and confirmation do not match.');
                                return;
                            }
                            await api.changePassword(currentPassword, newPassword);
                            alert('Password changed successfully.');
                            document.getElementById('current_password').value = '';
                            document.getElementById('new_password').value = '';
                            document.getElementById('confirm_new_password').value = '';
                        } catch (error) {
                            alert('Failed to change password: ' + error.message);
                        }
                    });
                }
            }, 0);

            return html;
        } catch (error) {
            return `<div class="error">Error loading settings: ${components.escapeHtml(error.message)}</div>`;
        }
    },

};
