// frontend/js/components.js
const components = {
    escapeHtml(value) {
        return String(value ?? '').replace(/[&<>"']/g, (character) => ({
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            '"': '&quot;',
            "'": '&#39;',
        })[character]);
    },

    showModal(title, content, onSubmit, submitLabel = 'Submit') {
        let modal = document.getElementById('dynamicModal');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'dynamicModal';
            modal.className = 'modal';
            document.body.appendChild(modal);
        }
        modal.innerHTML = `
            <div class="modal-content" role="dialog" aria-modal="true" aria-labelledby="dynamicModalTitle" tabindex="-1">
                <h2 id="dynamicModalTitle">${this.escapeHtml(title)}</h2>
                ${content}
                <div class="modal-actions">
                    <button class="btn-primary" id="modalSubmit" type="button">${this.escapeHtml(submitLabel)}</button>
                    <button class="btn-secondary" id="modalClose" type="button">Cancel</button>
                </div>
            </div>
        `;
        modal.classList.add('active');
        modal.setAttribute('aria-hidden', 'false');
        modal.querySelector('.modal-content').focus();
        document.getElementById('modalSubmit').onclick = async () => {
            try {
                const submitted = await onSubmit();
                if (submitted !== false) this.hideModal();
            } catch (error) {
                alert(error.message || 'The operation failed.');
            }
        };
        document.getElementById('modalClose').onclick = () => {
            this.hideModal();
        };
    },

    hideModal() {
        const modal = document.getElementById('dynamicModal');
        if (modal) {
            modal.classList.remove('active');
            modal.setAttribute('aria-hidden', 'true');
        }
    },

    renderTable(columns, data, actions = null) {
        const toClass = (name) => name.toString().trim().toLowerCase().replace(/[\s_]+/g, '-').replace(/[^a-z0-9\-]/g, '');
        const toLabel = (name) => name.toString().trim().replace(/[_]/g, ' ').replace(/\b\w/g, l => l.toUpperCase());
        const formatValue = (col, value) => {
            if (value === null || value === undefined || value === '') return '-';
            if (typeof value === 'boolean') {
                if (col === 'has_account') return value ? 'Yes' : 'No';
                return value ? 'Active' : 'Inactive';
            }
            if (col === 'appointment_date' || col === 'date_of_birth' || col === 'follow_up_date') {
                const date = new Date(value);
                return date.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
            }
            if (col === 'appointment_time') {
                const time = value.toString().slice(0, 5);
                const [hours, minutes] = time.split(':');
                const hour = parseInt(hours);
                const ampm = hour >= 12 ? 'PM' : 'AM';
                const displayHour = hour % 12 || 12;
                return `${displayHour}:${minutes} ${ampm}`;
            }
            if (col === 'status') {
                return this.escapeHtml(value.toString().charAt(0).toUpperCase() + value.toString().slice(1));
            }
            return this.escapeHtml(value);
        };
        return `
            <table>
                <thead>
                    <tr>${columns.map(col => `<th class="col-${toClass(col)}">${toLabel(col)}</th>`).join('')}${actions ? '<th class="col-actions">Actions</th>' : ''}</tr>
                </thead>
                <tbody>
                    ${data.map(row => `
                        <tr>
                            ${columns.map(col => `<td class="col-${toClass(col)}">${formatValue(col, row[col])}</td>`).join('')}
                            ${actions ? `<td class="col-actions">${actions(row)}</td>` : ''}
                        </tr>
                    `).join('')}
                </tbody>
            </table>
        `;
    }
};