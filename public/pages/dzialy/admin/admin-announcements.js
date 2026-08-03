/**
 * Admin Announcements Management
 */
(function () {
    let annQuill = null;
    let annCurrentEditingId = null;
    let announcementExtras = {};
    let annSocket = null;

    // Initialize when script loads
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initAdminAnnouncements);
    } else {
        initAdminAnnouncements();
    }

    let annAllTargetsUsers = [];
    let annSelectedTargets = [];

    function initAdminAnnouncements() {
        console.log('Initializing Admin Announcements...');
        initQuill();
        initAnnouncementSocket();
        loadAnnouncementTargets();

        const allBtn = document.getElementById('annTargetAllBtn');
        if (allBtn) {
            allBtn.addEventListener('click', () => {
                const isActive = allBtn.classList.contains('active');
                if (isActive) {
                    allBtn.classList.remove('active');
                    allBtn.textContent = 'Wszyscy';
                } else {
                    annSelectedTargets = [];
                    allBtn.classList.add('active');
                    allBtn.textContent = 'Wszyscy ✓';
                }
                renderAnnSelectedTargets();
                renderAnnTargetUsers(document.getElementById('annTargetSearch')?.value || '');
            });
        }

        const searchInput = document.getElementById('annTargetSearch');
        if (searchInput) {
            searchInput.addEventListener('input', () => {
                renderAnnTargetUsers(searchInput.value);
            });
        }

        const form = document.getElementById('announcementForm');
        if (form && form.dataset.announcementReady !== 'true') {
            form.dataset.announcementReady = 'true';
            form.addEventListener('submit', handleAnnouncementSubmit);
        }
    }

    async function loadAnnouncementTargets() {
        const usersContainer = document.getElementById('annTargetUsers');
        if (!usersContainer) return;

        try {
            const res = await fetch('/api/announcements/targets');
            annAllTargetsUsers = await res.json();
            renderAnnTargetUsers();
        } catch (err) {
            console.error('Error loading targets:', err);
        }
    }

    function renderAnnTargetUsers(searchTerm = '') {
        const usersContainer = document.getElementById('annTargetUsers');
        if (!usersContainer) return;

        const filtered = annAllTargetsUsers.filter(u => 
            u.username.toLowerCase().includes(searchTerm.toLowerCase())
        );

        if (filtered.length === 0) {
            usersContainer.innerHTML = '<div class="announcement-target-empty">Brak wyników</div>';
            return;
        }

        usersContainer.innerHTML = filtered.map(user => {
            const isSelected = annSelectedTargets.includes(user.username);
            const initial = user.username.charAt(0).toUpperCase();
            
            return `
                <div class="target-user ${isSelected ? 'selected' : ''}" 
                     data-username="${escapeHtml(user.username)}"
                     onclick="toggleAnnTarget('${escapeHtml(user.username)}')">
                    ${user.avatar 
                        ? `<img src="${user.avatar}" alt="${user.username}">`
                        : `<div class="target-user-initial">${initial}</div>`
                    }
                    <span>${escapeHtml(user.username)}</span>
                </div>
            `;
        }).join('');
    }

    function toggleAnnTarget(username) {
        const allBtn = document.getElementById('annTargetAllBtn');
        
        if (allBtn) {
            allBtn.classList.remove('active');
            allBtn.textContent = 'Wszyscy';
        }

        const idx = annSelectedTargets.indexOf(username);
        if (idx > -1) {
            annSelectedTargets.splice(idx, 1);
        } else {
            annSelectedTargets.push(username);
        }

        renderAnnSelectedTargets();
        renderAnnTargetUsers(document.getElementById('annTargetSearch')?.value || '');
    }

    function renderAnnSelectedTargets() {
        const container = document.getElementById('annSelectedTargets');
        if (!container) return;

        if (annSelectedTargets.length === 0) {
            container.innerHTML = '';
            return;
        }

        container.innerHTML = annSelectedTargets.map(username => {
            const user = annAllTargetsUsers.find(u => u.username === username);
            const initial = username.charAt(0).toUpperCase();
            
            return `
                <div class="announcement-selected-target">
                    ${user && user.avatar 
                        ? `<img src="${user.avatar}" alt="${username}">`
                        : `<div class="announcement-selected-initial">${initial}</div>`
                    }
                    <span>${escapeHtml(username)}</span>
                    <button type="button" class="announcement-target-remove" onclick="toggleAnnTarget('${escapeHtml(username)}')" aria-label="Usuń odbiorcę">&times;</button>
                </div>
            `;
        }).join('');
    }

    function initQuill() {
        if (annQuill) return;

        const editorContainer = document.getElementById('announcementEditor');
        if (!editorContainer) {
            console.warn('Announcement editor container not found');
            return;
        }

        if (typeof Quill === 'undefined') {
            console.error('Quill is not defined. Retrying in 500ms...');
            setTimeout(initQuill, 500);
            return;
        }

        try {
            annQuill = new Quill('#announcementEditor', {
                theme: 'snow',
                modules: {
                    toolbar: [
                        [{ 'header': [1, 2, 3, false] }],
                        ['bold', 'italic', 'underline', 'strike'],
                        [{ 'list': 'ordered' }, { 'list': 'bullet' }],
                        [{ 'color': [] }, { 'background': [] }],
                        ['link', 'clean']
                    ]
                }
            });
            console.log('Quill initialized for announcements');
        } catch (e) {
            console.error('Error initializing Quill:', e);
        }
    }

    function initAnnouncementSocket() {
        if (annSocket || typeof io === 'undefined') return;
        annSocket = io({ path: '/socket.io/' });
        annSocket.on('connect', () => {
            annSocket.emit('page_presence', {
                action: 'enter',
                page: 'admin-announcements',
                tab: 'all',
            });
        });
        annSocket.on('announcement_comment_added', handleAnnouncementCommentEvent);
        annSocket.on('announcement_reaction_updated', handleAnnouncementReactionEvent);
    }

    async function loadAnnouncements() {
        const listContainer = document.getElementById('announcementsListContent');
        if (!listContainer) return;

        listContainer.innerHTML = '<div class="loading">Ładowanie ogłoszeń...</div>';

        try {
            const response = await fetch('/api/announcements');
            if (!response.ok) throw new Error('Błąd podczas pobierania ogłoszeń');

            const announcements = await response.json();
            renderAnnouncements(announcements);
        } catch (error) {
            console.error(error);
            listContainer.innerHTML = `<div class="error-message">Error: ${error.message}</div>`;
        }
    }

    function renderAnnouncements(announcements) {
        const listContainer = document.getElementById('announcementsListContent');
        if (!listContainer) return;
        announcementExtras = {};

        if (announcements.length === 0) {
            listContainer.innerHTML = '<div class="no-data">Brak ogłoszeń.</div>';
            return;
        }

        const html = `
            <div class="announcements-grid">
                ${announcements.map(a => {
            const date = new Date(a.created_at).toLocaleString('pl-PL');
            const reactions = a.reactions || { like: 0, heart: 0, sad: 0 };
            const comments = Array.isArray(a.comments) ? a.comments : [];
            const commentCount = comments.length;
            announcementExtras[a.id] = { reactions, comments };
            const safeTitle = escapeHtml(a.title);
            const safeCreator = escapeHtml(a.creator_name || 'System');
            return `
                <article class="announcement-card" id="ann-row-${a.id}">
                    <div class="announcement-card-header">
                        <div>
                            <span class="announcement-date">${date}</span>
                            <h3>${safeTitle}</h3>
                        </div>
                        <span class="announcement-author">${safeCreator}</span>
                    </div>
                    <div class="announcement-meta" id="ann-meta-${a.id}">
                        ${renderReactionsSummary(reactions, commentCount)}
                    </div>
                    <div class="announcement-actions">
                        <button class="btn btn-sm btn-secondary" id="stats-btn-${a.id}" onclick="viewAnnouncementStats(${a.id})">Szczegóły</button>
                        <button class="btn btn-sm btn-danger" onclick="deleteAnnouncement(${a.id})">Usuń</button>
                    </div>
                </article>
            `;
                }).join('')}
            </div>
        `;

        listContainer.innerHTML = html;
    }

    function openAnnouncementModal() {
        const modal = document.getElementById('announcementModal');
        if (!modal) return;
        modal.classList.add('active');
        modal.style.display = 'flex';
        setTimeout(() => document.getElementById('announcementTitle')?.focus(), 50);
    }

    function closeAnnouncementModal() {
        const modal = document.getElementById('announcementModal');
        if (!modal) return;
        modal.classList.remove('active');
        modal.style.display = 'none';
    }

    function resetAnnForm() {
        annCurrentEditingId = null;
        const titleEl = document.getElementById('annInlineTitle');
        const inputEl = document.getElementById('announcementTitle');
        const resetBtn = document.getElementById('annResetBtn');
        const submitBtn = document.getElementById('saveAnnouncementBtn');
        const allBtn = document.getElementById('annTargetAllBtn');

        if (titleEl) titleEl.innerText = 'Opublikuj nowe ogłoszenie';
        if (inputEl) inputEl.value = '';
        if (resetBtn) resetBtn.style.display = 'none';
        if (submitBtn) submitBtn.innerText = 'Opublikuj';
        
        annSelectedTargets = [];
        if (allBtn) {
            allBtn.classList.remove('active');
            allBtn.textContent = 'Wszyscy';
        }
        renderAnnSelectedTargets();
        renderAnnTargetUsers();

        if (annQuill) {
            annQuill.setContents([]);
        }
    }

    async function handleAnnouncementSubmit(e) {
        e.preventDefault();

        const title = document.getElementById('announcementTitle').value;
        const content = annQuill ? annQuill.root.innerHTML : '';
        const allBtn = document.getElementById('annTargetAllBtn');
        const isAllSelected = allBtn && allBtn.classList.contains('active');
        const targets = isAllSelected ? [] : annSelectedTargets;

        if (!title || (annQuill && annQuill.getText().trim().length === 0)) {
            alert('Tytuł i treść są wymagane!');
            return;
        }

        const btn = document.getElementById('saveAnnouncementBtn');
        if (btn) {
            btn.disabled = true;
            btn.innerText = 'Zapisywanie...';
        }

        const method = annCurrentEditingId ? 'PUT' : 'POST';
        const url = annCurrentEditingId ? `/api/announcements/${annCurrentEditingId}` : '/api/announcements';

        try {
            const response = await fetch(url, {
                method: method,
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ title, content, targets })
            });

            if (!response.ok) throw new Error('Błąd podczas zapisywania ogłoszenia');

            resetAnnForm();
            closeAnnouncementModal();
            loadAnnouncements();
            alert('Ogłoszenie zapisane pomyślnie!');
        } catch (error) {
            alert('Błąd: ' + error.message);
        } finally {
            if (btn) {
                btn.disabled = false;
                btn.innerText = annCurrentEditingId ? 'Zaktualizuj' : 'Opublikuj';
            }
        }
    }

    async function deleteAnnouncement(id) {
        if (!(await confirm('Czy na pewno chcesz usunąć to ogłoszenie?'))) return;

        try {
            const response = await fetch(`/api/announcements/${id}`, {
                method: 'DELETE'
            });

            if (!response.ok) throw new Error('Błąd podczas usuwania');

            loadAnnouncements();
        } catch (error) {
            alert('Błąd: ' + error.message);
        }
    }

    async function viewAnnouncementStats(id) {
        const modal = document.getElementById('announcementStatsModal');
        const modalContent = document.getElementById('announcementStatsModalContent');
        const btn = document.getElementById(`stats-btn-${id}`);

        if (!modal || !modalContent) return;

        modalContent.innerHTML = `<div id="ann-stats-container-${id}" class="announcement-stats-modal-inner"><div class="loading">Ładowanie statystyk...</div></div>`;
        const container = document.getElementById(`ann-stats-container-${id}`);
        modal.classList.add('active');
        modal.style.display = 'flex';
        btn?.classList.add('active');
        container.innerHTML = '<div class="loading">Ładowanie statystyk...</div>';

        try {
            const response = await fetch(`/api/announcements/${id}/stats`);
            if (!response.ok) throw new Error('Błąd pobierania statystyk');

            const stats = await response.json();
            renderStats(id, stats);
        } catch (error) {
            container.innerHTML = `<div class="error-message">${error.message}</div>`;
        }
    }

    function closeAnnouncementStatsModal() {
        const modal = document.getElementById('announcementStatsModal');
        if (!modal) return;
        modal.classList.remove('active');
        modal.style.display = 'none';
        document.querySelectorAll('[id^="stats-btn-"]').forEach((button) => {
            button.classList.remove('active');
        });
    }

    function escapeHtml(value) {
        return String(value || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function renderReactionsSummary(reactions, commentCount) {
        const counts = reactions || { like: 0, heart: 0, sad: 0 };
        return `
            <div style="display: flex; flex-wrap: wrap; gap: 0.75rem; font-size: 0.85rem;">
                <span>\uD83D\uDC4D <strong>${counts.like || 0}</strong></span>
                <span>\u2764\uFE0F <strong>${counts.heart || 0}</strong></span>
                <span>\uD83D\uDE22 <strong>${counts.sad || 0}</strong></span>
                <span>\uD83D\uDCAC <strong>${commentCount}</strong></span>
            </div>
        `;
    }

    function renderCommentsList(comments) {
        if (!comments || comments.length === 0) {
            return '<p style="margin: 0; color: #64748b;">Brak komentarzy.</p>';
        }
        const map = {};
        comments.forEach(c => {
            const parentValue = c.parent_comment_id;
            const parentId = parentValue !== null && parentValue !== undefined && parentValue !== ''
                ? parseInt(parentValue, 10)
                : null;
            const parentKey = parentId && !Number.isNaN(parentId) ? String(parentId) : 'root';
            if (!map[parentKey]) map[parentKey] = [];
            map[parentKey].push(c);
        });

        const renderNode = (comment, depth) => {
            const user = escapeHtml(comment.username || 'Użytkownik');
            const text = escapeHtml(comment.comment || '');
            const date = comment.created_at ? new Date(comment.created_at).toLocaleString() : '-';
            const children = map[String(comment.id)] || [];
            const indent = Math.min(depth, 6) * 16;
            const border = depth > 0 ? 'border-left: 2px solid #e2e8f0; padding-left: 10px;' : '';
            const content = `
                <div style="padding: 0.5rem 0; border-bottom: 1px solid #e2e8f0; margin-left: ${indent}px; ${border}">
                    <div style="display: flex; justify-content: space-between; gap: 0.5rem; font-size: 0.75rem; color: #64748b;">
                        <span><strong>${user}</strong></span>
                        <span>${date}</span>
                    </div>
                    <div style="margin-top: 0.35rem; white-space: pre-wrap; color: #0f172a;">${text}</div>
                </div>
            `;
            const replies = children.map(child => renderNode(child, depth + 1)).join('');
            return content + replies;
        };

        const roots = map.root || [];
        return roots.map(c => renderNode(c, 0)).join('');
    }

    function updateAnnouncementRow(id) {
        const cell = document.getElementById(`ann-meta-${id}`);
        const extras = announcementExtras[id] || {};
        if (!cell) return;
        const comments = Array.isArray(extras.comments) ? extras.comments : [];
        cell.innerHTML = renderReactionsSummary(extras.reactions, comments.length);
    }

    function updateAnnouncementStatsView(id) {
        const reactionsEl = document.getElementById(`ann-stats-reactions-${id}`);
        const commentsEl = document.getElementById(`ann-stats-comments-${id}`);
        const extras = announcementExtras[id] || {};
        const comments = Array.isArray(extras.comments) ? extras.comments : [];

        if (reactionsEl) {
            reactionsEl.innerHTML = renderReactionsSummary(extras.reactions, comments.length);
        }
        if (commentsEl) {
            commentsEl.innerHTML = renderCommentsList(comments);
        }
    }

    function handleAnnouncementCommentEvent(payload) {
        if (!payload || !payload.announcementId || !payload.comment) return;
        const id = payload.announcementId;
        if (!announcementExtras[id]) {
            announcementExtras[id] = { reactions: { like: 0, heart: 0, sad: 0 }, comments: [] };
        }
        const comments = announcementExtras[id].comments || [];
        const exists = payload.comment.id && comments.some(c => c.id === payload.comment.id);
        if (!exists) {
            comments.push(payload.comment);
            announcementExtras[id].comments = comments;
        }
        updateAnnouncementRow(id);
        updateAnnouncementStatsView(id);
    }

    function handleAnnouncementReactionEvent(payload) {
        if (!payload || !payload.announcementId || !payload.reactions) return;
        const id = payload.announcementId;
        if (!announcementExtras[id]) {
            announcementExtras[id] = { reactions: { like: 0, heart: 0, sad: 0 }, comments: [] };
        }
        announcementExtras[id].reactions = payload.reactions;
        updateAnnouncementRow(id);
        updateAnnouncementStatsView(id);
    }

    function renderStats(id, stats) {
        const container = document.getElementById(`ann-stats-container-${id}`);
        if (!container) return;

        const extras = announcementExtras[id] || {};
        const reactions = extras.reactions || { like: 0, heart: 0, sad: 0 };
        const comments = Array.isArray(extras.comments) ? extras.comments : [];

        const reactionsSection = `
            <div id="ann-stats-reactions-${id}">
                ${renderReactionsSummary(reactions, comments.length)}
            </div>
        `;

        const commentsSection = `
            <div style="margin-bottom: 1rem;">
                <div style="font-weight: 600; color: #1e293b; margin-bottom: 0.5rem;">Komentarze</div>
                <div id="ann-stats-comments-${id}" style="max-height: 360px; overflow-y: auto; border: 1px solid #e2e8f0; border-radius: 8px; padding: 0.75rem; background: #ffffff;">
                    ${renderCommentsList(comments)}
                </div>
            </div>
        `;

        if (stats.length === 0) {
            container.innerHTML = `
                ${reactionsSection}
                ${commentsSection}
                <p style="margin: 0; color: #64748b;">Brak danych o użytkownikach (brak zarejestrowanych osób w systemie poza adminami).</p>
            `;
            return;
        }

        const readCount = stats.filter(s => s.is_read).length;
        const totalCount = stats.length;
        const percent = Math.round((readCount / totalCount) * 100);

        let html = `
            ${reactionsSection}
            ${commentsSection}
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 1rem; padding-bottom: 0.5rem; border-bottom: 1px solid #e2e8f0;">
                <span style="font-weight: bold; color: #1e293b;">📊 Statystyki odczytu</span>
                <span style="background: #eef2ff; color: #4338ca; padding: 4px 12px; border-radius: 20px; font-size: 0.85rem; font-weight: 600;">
                    Przeczytało: ${readCount} z ${totalCount} (${percent}%)
                </span>
            </div>
            <div style="max-height: 520px; overflow-y: auto;">
                <table style="width: 100%; border-collapse: collapse; font-size: 0.85rem;">
                    <thead>
                        <tr style="text-align: left; background: #f1f5f9;">
                            <th style="padding: 8px; border-bottom: 2px solid #e2e8f0;">Użytkownik</th>
                            <th style="padding: 8px; border-bottom: 2px solid #e2e8f0;">Dział</th>
                            <th style="padding: 8px; border-bottom: 2px solid #e2e8f0;">Status</th>
                            <th style="padding: 8px; border-bottom: 2px solid #e2e8f0;">Data odczytu</th>
                        </tr>
                    </thead>
                    <tbody>
        `;

        stats.forEach(s => {
            const readDate = s.read_at ? new Date(s.read_at).toLocaleString() : '-';
            html += `
                <tr style="border-bottom: 1px solid #f1f5f9;">
                    <td style="padding: 8px;"><strong>${s.username}</strong></td>
                    <td style="padding: 8px;">${s.department || '-'}</td>
                    <td style="padding: 8px;">
                        <span style="display: inline-block; width: 10px; height: 10px; border-radius: 50%; margin-right: 6px; background: ${s.is_read ? '#10b981' : '#cbd5e1'};"></span>
                        ${s.is_read ? '<span style="color: #059669; font-weight: 500;">Przeczytane</span>' : '<span style="color: #64748b;">Nieprzeczytane</span>'}
                    </td>
                    <td style="padding: 8px; color: #64748b;">${readDate}</td>
                </tr>
            `;
        });

        html += `
                    </tbody>
                </table>
            </div>
        `;

        container.innerHTML = html;
    }

    // Global scope for onclick handlers
    window.openAnnouncementModal = openAnnouncementModal;
    window.closeAnnouncementModal = closeAnnouncementModal;
    window.closeAnnouncementStatsModal = closeAnnouncementStatsModal;
    window.resetAnnForm = resetAnnForm;
    window.deleteAnnouncement = deleteAnnouncement;
    window.viewAnnouncementStats = viewAnnouncementStats;
    window.loadAnnouncements = loadAnnouncements;
    window.toggleAnnTarget = toggleAnnTarget;

})();
