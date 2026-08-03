// admin-users.js

const tableBody = document.getElementById('registeredUsersList');
let accessOptions = { departments: [], modules: [] };

function escapeHtml(value) {
    return String(value || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

function normalizeSlug(value) {
    return String(value || '').trim().toLowerCase();
}

function getUserDepartmentAccesses(user) {
    const structured = user.access?.departments;
    if (Array.isArray(structured) && structured.length) return structured;

    return String(user.department || '')
        .split(',')
        .map((departmentSlug) => normalizeSlug(departmentSlug))
        .filter(Boolean)
        .map((departmentSlug) => ({ departmentSlug, accessLevel: 'read' }));
}

function getUserModuleAccesses(user) {
    const structured = user.access?.modules;
    return Array.isArray(structured) ? structured : [];
}

function isDepartmentChecked(user, departmentSlug) {
    return getUserDepartmentAccesses(user).some(
        (access) => normalizeSlug(access.departmentSlug) === normalizeSlug(departmentSlug),
    );
}

function getModuleAccess(user, moduleSlug) {
    return getUserModuleAccesses(user).find(
        (access) =>
            normalizeSlug(access.moduleSlug) === normalizeSlug(moduleSlug) &&
            (!access.scopeKey || access.scopeKey === 'global'),
    );
}

function formatAccessLevel(level) {
    const labels = {
        read: 'Odczyt',
        write: 'Edycja',
        manage: 'Zarządzanie',
    };
    return labels[level] || 'Odczyt';
}

function injectAccessStyles() {
    if (document.getElementById('access-editor-styles')) return;
    const style = document.createElement('style');
    style.id = 'access-editor-styles';
    style.textContent = `
        .access-summary {
            display: flex;
            flex-wrap: wrap;
            gap: 6px;
            max-width: 100%;
        }
        .access-chip {
            display: inline-flex;
            align-items: center;
            gap: 4px;
            padding: 4px 8px;
            border-radius: 999px;
            background: #eef2ff;
            color: #3730a3;
            font-size: 0.78rem;
            font-weight: 700;
        }
        .access-chip-muted {
            background: #f1f5f9;
            color: #64748b;
        }
        .user-access-row {
            cursor: default;
        }
        .user-access-row td {
            padding-top: 0.55rem;
            padding-bottom: 0.55rem;
            vertical-align: middle;
        }
        .user-access-row.is-expanded td {
            border-bottom-color: transparent;
        }
        .user-login-cell {
            display: block;
        }
        .access-actions-cell {
            display: flex;
            gap: 0.35rem;
            align-items: center;
            justify-content: flex-end;
            flex-wrap: wrap;
        }
        .access-toggle-btn {
            min-width: 90px;
        }
        .registered-users-table {
            width: 100%;
            table-layout: fixed;
        }
        .registered-users-table th,
        .registered-users-table td {
            overflow: hidden;
        }
        .registered-users-table .col-id { width: 54px; }
        .registered-users-table .col-login { width: 22%; }
        .registered-users-table .col-departments { width: 23%; }
        .registered-users-table .col-modules { width: 28%; }
        .registered-users-table .col-created { width: 110px; }
        .registered-users-table .col-actions { width: 210px; }
        .access-editor-row td {
            padding: 0 0.75rem 0.9rem;
            background: #f8fafc;
            color: #334155;
            font-family: inherit;
            text-align: left;
        }
        .access-editor-row[hidden] {
            display: none;
        }
        .access-editor {
            display: grid;
            grid-template-columns: minmax(240px, 0.9fr) minmax(320px, 1.4fr);
            gap: 1rem;
            border: 1px solid #dbe3ef;
            border-radius: 8px;
            background: #ffffff;
            padding: 0.85rem;
            color: #334155;
            font-family: inherit;
            line-height: 1.45;
            box-shadow: inset 0 1px 0 rgba(255,255,255,0.8);
        }
        .access-panel {
            border: 1px solid #e2e8f0;
            border-radius: 8px;
            background: #fff;
            overflow: hidden;
        }
        .access-panel-header {
            padding: 0.75rem 0.9rem;
            border-bottom: 1px solid #e2e8f0;
            background: #f8fafc;
        }
        .access-panel-header strong {
            display: block;
            color: #0f172a;
            font-size: 0.9rem;
        }
        .access-panel-header span {
            color: #64748b;
            font-size: 0.78rem;
        }
        .access-options {
            display: grid;
            gap: 0.55rem;
            padding: 0.8rem;
        }
        .access-resource-grid {
            grid-template-columns: repeat(auto-fit, minmax(230px, 1fr));
        }
        .access-option-card {
            display: grid;
            grid-template-columns: auto 1fr auto;
            gap: 0.65rem;
            align-items: center;
            padding: 0.58rem 0.65rem;
            border: 1px solid #e2e8f0;
            border-radius: 8px;
            background: #ffffff;
        }
        .access-option-card input {
            width: 16px;
            height: 16px;
            accent-color: #2563eb;
        }
        .access-option-title {
            display: block;
            color: #111827;
            font-size: 0.86rem;
            font-weight: 700;
        }
        .access-option-description {
            display: block;
            color: #64748b;
            font-size: 0.75rem;
            line-height: 1.25;
            margin-top: 2px;
        }
        .access-level-select {
            min-width: 108px;
            border: 1px solid #cbd5e1;
            border-radius: 6px;
            padding: 0.35rem 0.45rem;
            background: #fff;
            color: #0f172a;
            font-size: 0.78rem;
        }
        .access-actions {
            display: flex;
            justify-content: flex-end;
            gap: 0.5rem;
            grid-column: 1 / -1;
            border-top: 1px solid #e2e8f0;
            padding-top: 0.85rem;
        }
        @media (max-width: 1100px) {
            .access-editor {
                grid-template-columns: 1fr;
            }
        }
    `;
    document.head.appendChild(style);
}

async function loadAccessOptions() {
    try {
        const response = await fetch('/api/admin/access-options', { credentials: 'include' });
        if (!response.ok) throw new Error('Failed to fetch access options');
        accessOptions = await response.json();
        renderDepartmentFilter();
        renderCreateUserAccessEditors();
    } catch (error) {
        console.error('Error loading access options:', error);
        accessOptions = { departments: [], modules: [] };
    }
}

function renderDepartmentFilter() {
    const departmentFilter = document.getElementById('departmentFilter');
    if (!departmentFilter) return;

    const selected = departmentFilter.value;
    departmentFilter.innerHTML = [
        '<option value="">Wszystkie działy</option>',
        ...accessOptions.departments.map(
            (department) =>
                `<option value="${escapeHtml(department.slug)}">${escapeHtml(department.name)}</option>`,
        ),
    ].join('');
    departmentFilter.value = selected;
}

async function loadRegisteredUsers() {
    const searchTerm = document.getElementById('nicknameSearch')?.value.toLowerCase().trim() || '';
    const deptFilter = document.getElementById('departmentFilter')?.value || '';

    try {
        const response = await fetch('/api/admin/users', { credentials: 'include' });
        if (!response.ok) {
            if (response.status === 401 || response.status === 403) {
                tableBody.innerHTML =
                    '<tr><td colspan="6" class="text-red-500">Brak uprawnień. Zaloguj się jako admin.</td></tr>';
                return;
            }
            throw new Error('Failed to fetch');
        }
        let users = await response.json();

        if (deptFilter) {
            users = users.filter((user) => isDepartmentChecked(user, deptFilter));
        }
        if (searchTerm) {
            users = users.filter(
                (user) => String(user.username || '').toLowerCase().includes(searchTerm),
            );
        }

        renderUsersTable(users);
    } catch (error) {
        console.error('Error loading users:', error);
        tableBody.innerHTML = '<tr><td colspan="6">Błąd ładowania danych.</td></tr>';
    }
}

function renderDepartmentSummary(user) {
    const accesses = getUserDepartmentAccesses(user);
    if (!accesses.length) return '<span class="access-chip access-chip-muted">Brak działu</span>';

    const departments = new Map(accessOptions.departments.map((department) => [department.slug, department]));
    const visible = accesses
        .slice(0, 3)
        .map((access) => {
            const department = departments.get(normalizeSlug(access.departmentSlug));
            const name = department?.name || access.departmentName || access.departmentSlug;
            return `<span class="access-chip">${escapeHtml(name)}</span>`;
        })
        .join('');
    return visible + (accesses.length > 3 ? `<span class="access-chip access-chip-muted">+${accesses.length - 3}</span>` : '');
}

function renderModuleSummary(user) {
    const accesses = getUserModuleAccesses(user).filter(
        (access) => !access.scopeKey || access.scopeKey === 'global',
    );
    if (!accesses.length) return '<span class="access-chip access-chip-muted">Brak zasobów</span>';

    const visible = accesses
        .slice(0, 3)
        .map(
            (access) =>
                `<span class="access-chip">${escapeHtml(access.moduleName || access.moduleSlug)}: ${formatAccessLevel(access.accessLevel)}</span>`,
        )
        .join('');
    return visible + (accesses.length > 3 ? `<span class="access-chip access-chip-muted">+${accesses.length - 3}</span>` : '');
}

function renderDepartmentEditor(user = {}) {
    return accessOptions.departments
        .map((department) => {
            const checked = isDepartmentChecked(user, department.slug);
            const access = getUserDepartmentAccesses(user).find(
                (item) => normalizeSlug(item.departmentSlug) === normalizeSlug(department.slug),
            );
            const level = access?.accessLevel || 'read';
            return `
                <label class="access-option-card">
                    <input type="checkbox" class="dept-access-cb" value="${escapeHtml(department.slug)}" ${checked ? 'checked' : ''}>
                    <span>
                        <span class="access-option-title">${escapeHtml(department.name)}</span>
                        <span class="access-option-description">${escapeHtml(department.slug)}</span>
                    </span>
                    <select class="access-level-select dept-access-level" data-slug="${escapeHtml(department.slug)}">
                        <option value="read" ${level === 'read' ? 'selected' : ''}>Odczyt</option>
                        <option value="write" ${level === 'write' ? 'selected' : ''}>Edycja</option>
                        <option value="manage" ${level === 'manage' ? 'selected' : ''}>Zarządzanie</option>
                    </select>
                </label>
            `;
        })
        .join('');
}

function renderModuleEditor(user = {}) {
    return accessOptions.modules
        .map((module) => {
            const access = getModuleAccess(user, module.slug);
            const checked = Boolean(access);
            const level = access?.accessLevel || 'read';
            return `
                <label class="access-option-card">
                    <input type="checkbox" class="module-access-cb" value="${escapeHtml(module.slug)}" ${checked ? 'checked' : ''}>
                    <span>
                        <span class="access-option-title">${escapeHtml(module.name)}</span>
                        <span class="access-option-description">${escapeHtml(module.description || module.slug)}</span>
                    </span>
                    <select class="access-level-select module-access-level" data-slug="${escapeHtml(module.slug)}">
                        <option value="read" ${level === 'read' ? 'selected' : ''}>Odczyt</option>
                        <option value="write" ${level === 'write' ? 'selected' : ''}>Edycja</option>
                        <option value="manage" ${level === 'manage' ? 'selected' : ''}>Zarządzanie</option>
                    </select>
                </label>
            `;
        })
        .join('');
}

function renderAccessEditor(user) {
    return `
        <div class="access-editor" data-id="${user.id}">
            <section class="access-panel">
                <div class="access-panel-header">
                    <strong>Przypisanie do działów</strong>
                    <span>Użytkownik może mieć dostęp do wielu działów jednocześnie.</span>
                </div>
                <div class="access-options">
                    ${renderDepartmentEditor(user)}
                </div>
            </section>
            <section class="access-panel">
                <div class="access-panel-header">
                    <strong>Uprawnienia do zasobów</strong>
                    <span>Moduły są niezależne od działów i później podepniemy je pod konkretne ścieżki.</span>
                </div>
                <div class="access-options access-resource-grid">
                    ${renderModuleEditor(user)}
                </div>
            </section>
            <div class="access-actions">
                <button class="save-btn btn btn-sm btn-primary" onclick="updateUser(${user.id})">Zapisz zmiany</button>
            </div>
        </div>
    `;
}

function renderUsersTable(users) {
    if (!tableBody) return;
    injectAccessStyles();
    tableBody.innerHTML = '';

    users.forEach((user) => {
        const row = document.createElement('tr');
        row.className = 'user-access-row';
        row.dataset.userId = String(user.id);
        const encodedUsername = encodeURIComponent(user.username || '').replace(/'/g, '%27');
        row.innerHTML = `
            <td>${user.id}</td>
            <td>
                <div class="user-login-cell">
                    <strong>${escapeHtml(user.username)}</strong>
                </div>
            </td>
            <td><div class="access-summary">${renderDepartmentSummary(user)}</div></td>
            <td><div class="access-summary">${renderModuleSummary(user)}</div></td>
            <td>${new Date(user.created_at).toLocaleDateString()}</td>
            <td>
                <div class="access-actions-cell">
                    <button class="btn btn-sm btn-secondary access-toggle-btn" onclick="toggleUserAccessDetails(${user.id})">Szczegóły</button>
                    <button class="btn btn-sm btn-warning" onclick="changeUserPassword(${user.id}, decodeURIComponent('${encodedUsername}'))">Hasło</button>
                    <button class="btn btn-sm btn-danger" onclick="deleteUser(${user.id}, decodeURIComponent('${encodedUsername}'))">Usuń</button>
                </div>
            </td>
        `;
        tableBody.appendChild(row);

        const editorRow = document.createElement('tr');
        editorRow.className = 'access-editor-row permissions-details-row';
        editorRow.dataset.userId = String(user.id);
        editorRow.hidden = true;
        editorRow.innerHTML = `<td colspan="6">${renderAccessEditor(user)}</td>`;
        tableBody.appendChild(editorRow);
    });
}

window.toggleUserAccessDetails = (userId) => {
    const row = document.querySelector(`.user-access-row[data-user-id="${userId}"]`);
    const editorRow = document.querySelector(`.access-editor-row[data-user-id="${userId}"]`);
    const button = row?.querySelector('.access-toggle-btn');
    if (!row || !editorRow) return;

    const nextExpanded = editorRow.hidden;
    editorRow.hidden = !nextExpanded;
    row.classList.toggle('is-expanded', nextExpanded);
    if (button) button.textContent = nextExpanded ? 'Zwiń' : 'Szczegóły';
};

function collectDepartmentAccesses(container) {
    return Array.from(container.querySelectorAll('.dept-access-cb:checked')).map((checkbox) => {
        const slug = checkbox.value;
        const levelSelect = Array.from(container.querySelectorAll('.dept-access-level')).find(
            (select) => select.dataset.slug === slug,
        );
        const level = levelSelect?.value || 'read';
        return {
            departmentSlug: slug,
            accessLevel: level,
        };
    });
}

function collectModuleAccesses(container) {
    return Array.from(container.querySelectorAll('.module-access-cb:checked')).map((checkbox) => {
        const slug = checkbox.value;
        const levelSelect = Array.from(container.querySelectorAll('.module-access-level')).find(
            (select) => select.dataset.slug === slug,
        );
        const level = levelSelect?.value || 'read';
        return {
            moduleSlug: slug,
            accessLevel: level,
        };
    });
}

window.updateUser = async (userId) => {
    const editor = document.querySelector(`.access-editor[data-id="${userId}"]`);
    if (!editor) return;

    const departmentAccesses = collectDepartmentAccesses(editor);
    const moduleAccesses = collectModuleAccesses(editor);

    try {
        const response = await fetch(`/api/admin/users/${userId}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ departmentAccesses, moduleAccesses }),
        });

        if (response.ok) {
            alert('Zaktualizowano użytkownika!');
            loadRegisteredUsers();
        } else {
            alert('Błąd aktualizacji.');
        }
    } catch (err) {
        console.error(err);
        alert('Błąd połączenia.');
    }
};

window.changeUserPassword = async (userId, username) => {
    const newPassword = await prompt(`Podaj nowe hasło dla użytkownika "${username}":`);

    if (!newPassword) return;

    if (newPassword.length < 4) {
        alert('Hasło musi mieć co najmniej 4 znaki.');
        return;
    }

    try {
        const response = await fetch(`/api/admin/users/${userId}/password`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ newPassword }),
        });

        const data = await response.json();

        if (response.ok) {
            alert(`Hasło dla użytkownika "${username}" zostało zmienione!`);
        } else {
            alert(`Błąd: ${data.error || 'Nie udało się zmienić hasła.'}`);
        }
    } catch (err) {
        console.error(err);
        alert('Błąd połączenia z serwerem.');
    }
};

window.deleteUser = async (userId, username) => {
    if (!(await confirm(`Czy na pewno chcesz USUNĄĆ konto użytkownika "${username}"?`))) return;

    try {
        const response = await fetch(`/api/admin/users/${userId}`, {
            method: 'DELETE',
            credentials: 'include',
        });

        if (response.ok) {
            alert('Użytkownik został usunięty.');
            loadRegisteredUsers();
        } else {
            const data = await response.json();
            alert(`Błąd usuwania: ${data.error || 'Nieznany błąd'}`);
        }
    } catch (err) {
        console.error(err);
        alert('Błąd połączenia z serwerem.');
    }
};

function renderCreateUserAccessEditors() {
    const deptsContainer = document.getElementById('newUserDepts');
    const modulesContainer = document.getElementById('newUserModules');
    if (deptsContainer) {
        deptsContainer.innerHTML = renderDepartmentEditor();
    }
    if (modulesContainer) {
        modulesContainer.innerHTML = renderModuleEditor();
    }
}

window.openCreateUserModal = () => {
    const modal = document.getElementById('createUserModal');
    if (modal) {
        const form = document.getElementById('createUserForm');
        if (form) form.reset();
        renderCreateUserAccessEditors();
        modal.classList.add('active');
    }
};

window.closeModal = (modalId) => {
    const modal = document.getElementById(modalId);
    if (modal) {
        modal.classList.remove('active');
    }
};

document.getElementById('createUserForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();

    const username = document.getElementById('newUsername').value;
    const password = document.getElementById('newUserPassword').value;
    const form = e.currentTarget;
    const departmentAccesses = collectDepartmentAccesses(form);
    const moduleAccesses = collectModuleAccesses(form);

    try {
        const response = await fetch('/api/admin/users', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ username, password, departmentAccesses, moduleAccesses }),
        });

        if (response.ok) {
            alert('Użytkownik został utworzony!');
            closeModal('createUserModal');
            loadRegisteredUsers();
        } else {
            const data = await response.json();
            alert(`Błąd: ${data.error || 'Nie udało się stworzyć użytkownika'}`);
        }
    } catch (err) {
        console.error(err);
        alert('Błąd połączenia z serwerem.');
    }
});

document.addEventListener('DOMContentLoaded', async () => {
    injectAccessStyles();
    await loadAccessOptions();
    loadRegisteredUsers();

    const searchBtn = document.getElementById('searchBtn');
    const searchInput = document.getElementById('nicknameSearch');
    const departmentFilter = document.getElementById('departmentFilter');

    if (searchBtn) searchBtn.onclick = loadRegisteredUsers;
    if (searchInput) {
        searchInput.oninput = loadRegisteredUsers;
        searchInput.onkeypress = (e) => {
            if (e.key === 'Enter') loadRegisteredUsers();
        };
    }
    if (departmentFilter) {
        departmentFilter.onchange = loadRegisteredUsers;
    }
});
