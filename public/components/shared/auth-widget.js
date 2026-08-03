// Auth Widget - Injectable User Profile
// Usage: <script src="/auth-widget.js"></script>

(function () {
    function ensureGlobalToasts() {
        if (window.AppToasts || document.querySelector('script[data-global-toasts]')) return;

        const script = document.createElement('script');
        script.src = '/components/shared/toast-notifications.js';
        script.defer = true;
        script.dataset.globalToasts = 'true';
        document.head.appendChild(script);
    }

    ensureGlobalToasts();

    // Only run if not already running
    if (document.getElementById('auth-widget-container')) return;

    // Create container
    const container = document.createElement('div');
    container.id = 'auth-widget-container';
    Object.assign(container.style, {
        position: 'fixed',
        top: '10px',
        right: '25px', // Adjusted to not overlap with scrollbar
        zIndex: '100030',
        fontFamily: 'Segoe UI, Roboto, Helvetica, Arial, sans-serif',
        display: 'none', // Hidden until auth checked
        display: 'flex',
        alignItems: 'center',
        gap: '10px',
    });

    // Styles for the button and dropdown
    const style = document.createElement('style');
    style.textContent = `
        .auth-btn {
            background: rgba(255, 255, 255, 0.95);
            backdrop-filter: blur(4px);
            border: 1px solid #e2e8f0;
            padding: 8px 16px;
            border-radius: 20px;
            box-shadow: 0 2px 5px rgba(0,0,0,0.1);
            cursor: pointer;
            display: flex;
            align-items: center;
            gap: 8px;
            transition: all 0.2s;
            color: #334155;
            font-size: 14px;
            font-weight: 500;
        }
        .auth-btn:hover {
            background: white;
            box-shadow: 0 4px 12px rgba(0,0,0,0.15);
            transform: translateY(-1px);
        }
        .auth-avatar {
            width: 24px;
            height: 24px;
            background: linear-gradient(135deg, #3b82f6, #8b5cf6);
            border-radius: 50%;
            display: flex;
            align-items: center;
            justify-content: center;
            color: white;
            font-weight: bold;
            font-size: 12px;
        }
        .auth-dropdown {
            position: absolute;
            top: 120%;
            bottom: auto;
            right: 0;
            background: white;
            border: 1px solid #e2e8f0;
            border-radius: 12px;
            box-shadow: 0 10px 15px -3px rgba(0, 0, 0, 0.1);
            min-width: 180px;
            opacity: 0;
            transform: translateY(-10px);
            pointer-events: none;
            transition: all 0.2s;
            overflow: hidden;
            z-index: 100031;
        }
        .auth-dropdown.visible {
            opacity: 1;
            transform: translateY(0);
            pointer-events: auto;
        }
        .auth-item {
            padding: 10px 16px;
            color: #475569;
            text-decoration: none;
            display: block;
            transition: background 0.1s;
            cursor: pointer;
        }
        .auth-item:hover {
            background: #f1f5f9;
            color: #1e293b;
        }
        .auth-item.logout {
            color: #ef4444;
            border-top: 1px solid #e2e8f0;
        }
        .auth-item.logout:hover {
            background: #fef2f2;
            color: #dc2626;
        }
        
        /* Announcement Badge */
        .announcement-badge {
            background: #ef4444;
            color: white;
            width: 28px;
            height: 28px;
            border-radius: 50%;
            display: flex;
            align-items: center;
            justify-content: center;
            font-size: 12px;
            font-weight: bold;
            cursor: pointer;
            box-shadow: 0 2px 5px rgba(239, 68, 68, 0.3);
            transition: all 0.2s;
            border: 2px solid white;
            animation: pulse-red 2s infinite;
        }
        .announcement-badge:hover {
            transform: scale(1.1);
        }
        .announcement-badge.hidden {
            display: none;
        }

        @keyframes pulse-red {
            0% { transform: scale(1); box-shadow: 0 0 0 0 rgba(239, 68, 68, 0.7); }
            70% { transform: scale(1.05); box-shadow: 0 0 0 10px rgba(239, 68, 68, 0); }
            100% { transform: scale(1); box-shadow: 0 0 0 0 rgba(239, 68, 68, 0); }
        }

        /* Task Badge */
        .task-badge {
            background: #f59e0b;
            color: black;
            width: 22px;
            height: 22px;
            border-radius: 50%;
            display: flex;
            align-items: center;
            justify-content: center;
            font-size: 11px;
            font-weight: bold;
            cursor: pointer;
            box-shadow: 0 2px 5px rgba(245, 158, 11, 0.4);
            transition: all 0.2s;
            border: 2px solid white;
            animation: pulse-yellow 2s infinite;
        }
        .task-badge:hover {
            transform: scale(1.1);
        }
        .task-badge.hidden {
            display: none;
        }

        @keyframes pulse-yellow {
            0% { transform: scale(1); box-shadow: 0 0 0 0 rgba(245, 158, 11, 0.6); }
            70% { transform: scale(1.1); box-shadow: 0 0 0 8px rgba(245, 158, 11, 0); }
            100% { transform: scale(1); box-shadow: 0 0 0 0 rgba(245, 158, 11, 0); }
        }

        /* Task highlight in dropdown */
        .auth-item.tasks-unread {
            background: #fef3c7 !important;
            color: #92400e !important;
            font-weight: 600;
            border-left: 3px solid #f59e0b;
        }

        /* Announcement Modal */
        .ann-modal-overlay {
            position: fixed;
            top: 0;
            left: 0;
            width: 100%;
            height: 100%;
            background: rgba(0, 0, 0, 0.5);
            backdrop-filter: blur(2px);
            z-index: 200000;
            display: flex;
            align-items: center;
            justify-content: center;
            opacity: 0;
            pointer-events: none;
            transition: opacity 0.3s;
        }
        .ann-modal-overlay.visible {
            opacity: 1;
            pointer-events: auto;
        }
        .ann-modal {
            background: white;
            width: 90%;
            max-width: 600px;
            max-height: 80vh;
            border-radius: 16px;
            box-shadow: 0 20px 25px -5px rgba(0, 0, 0, 0.1);
            overflow: hidden;
            display: flex;
            flex-direction: column;
            transform: scale(0.9);
            transition: transform 0.3s;
        }
        .ann-modal-overlay.visible .ann-modal {
            transform: scale(1);
        }
        .ann-modal-header {
            padding: 16px 24px;
            background: #f8fafc;
            border-bottom: 1px solid #e2e8f0;
            display: flex;
            justify-content: space-between;
            align-items: center;
        }
        .ann-modal-title {
            font-size: 18px;
            font-weight: 600;
            color: #1e293b;
            margin: 0;
        }
        .ann-modal-close {
            background: none;
            border: none;
            color: #64748b;
            font-size: 24px;
            cursor: pointer;
            padding: 0;
            line-height: 1;
        }
        .ann-modal-body {
            padding: 24px;
            overflow-y: auto;
            color: #334155;
            line-height: 1.6;
        }
        .ann-modal-body h1, .ann-modal-body h2, .ann-modal-body h3 {
            margin-top: 0;
            color: #1e293b;
        }
        .ann-modal-footer {
            padding: 16px 24px;
            background: #f8fafc;
            border-top: 1px solid #e2e8f0;
            display: flex;
            justify-content: flex-end;
            flex-wrap: wrap;
            gap: 12px;
        }
        .ann-btn {
            padding: 8px 20px;
            border-radius: 8px;
            font-size: 14px;
            font-weight: 500;
            cursor: pointer;
            border: none;
            transition: all 0.2s;
        }
        .ann-btn-primary {
            background: #2563eb;
            color: white;
        }
        .ann-btn-primary:hover {
            background: #1d4ed8;
        }
        .ann-btn-soft {
            background: #ecfdf5;
            color: #047857;
        }
        .ann-btn-soft:hover {
            background: #d1fae5;
        }
        .ann-btn-secondary {
            background: #e2e8f0;
            color: #475569;
        }
        .ann-btn-secondary:hover {
            background: #cbd5e1;
        }
        .ann-btn:disabled {
            cursor: wait;
            opacity: 0.7;
        }
        .ann-meta {
            font-size: 12px;
            color: #94a3b8;
            margin-bottom: 15px;
            display: flex;
            justify-content: space-between;
        }

        /* Motivation Toast */
        .motivation-toast {
            position: fixed;
            bottom: -500px;
            left: 50%;
            transform: translateX(-50%);
            background: rgba(255, 255, 255, 0.95);
            backdrop-filter: blur(20px);
            -webkit-backdrop-filter: blur(20px);
            border: 1px solid rgba(255, 255, 255, 0.4);
            padding: 24px;
            border-radius: 24px;
            box-shadow: 0 20px 60px rgba(0,0,0,0.25);
            display: flex;
            flex-direction: column;
            align-items: center;
            gap: 20px;
            z-index: 200001;
            transition: all 0.6s cubic-bezier(0.34, 1.56, 0.64, 1);
            pointer-events: none;
            text-align: center;
            width: 320px;
        }
        .motivation-toast.visible {
            bottom: 30px;
        }
        .motivation-img {
            width: 250px;
            height: 250px;
            border-radius: 16px;
            object-fit: cover;
            border: 4px solid #6366f1;
            box-shadow: 0 8px 24px rgba(99, 102, 241, 0.3);
        }
        .motivation-text {
            color: #1e293b;
            font-weight: 700;
            font-size: 20px;
            line-height: 1.3;
        }
        @keyframes bounce {
            0%, 20%, 50%, 80%, 100% {transform: translateY(0);}
            40% {transform: translateY(-10px);}
            60% {transform: translateY(-5px);}
        }
    `;
    document.head.appendChild(style);

    // Create Modal Elements
    const modalOverlay = document.createElement('div');
    modalOverlay.className = 'ann-modal-overlay';
    modalOverlay.innerHTML = `
        <div class="ann-modal">
            <div class="ann-modal-header">
                <h3 class="ann-modal-title">Ogłoszenie Systemowe</h3>
                <button class="ann-modal-close">&times;</button>
            </div>
            <div class="ann-modal-body" id="ann-modal-body">
                <!-- Content -->
            </div>
            <div class="ann-modal-footer">
                <button class="ann-btn ann-btn-secondary" id="ann-modal-later">Później</button>
                <button class="ann-btn ann-btn-soft" id="ann-modal-read-all">Oznacz wszystkie zaległe jako przeczytane</button>
                <button class="ann-btn ann-btn-primary" id="ann-modal-read">Oznacz jako przeczytane</button>
            </div>
        </div>
    `;
    document.body.appendChild(modalOverlay);

    const modalBody = modalOverlay.querySelector('#ann-modal-body');
    const closeBtn = modalOverlay.querySelector('.ann-modal-close');
    const laterBtn = modalOverlay.querySelector('#ann-modal-later');
    const readAllBtn = modalOverlay.querySelector('#ann-modal-read-all');
    const readBtn = modalOverlay.querySelector('#ann-modal-read');

    let currentAnnouncement = null;

    function buildAuthContext(user) {
        const ACCESS_LEVELS = ['read', 'write', 'manage'];

        const isAll = user.department === 'all';

        const hasModuleAccess = (moduleSlug, requiredLevel = 'read') => {
            if (isAll) {
                return true;
            }

            const requiredLevelIndex = ACCESS_LEVELS.indexOf(requiredLevel);

            return (user.access?.modules || []).some(
                (access) =>
                    access.moduleSlug === moduleSlug &&
                    ACCESS_LEVELS.indexOf(access.accessLevel) >= requiredLevelIndex,
            );
        };

        const hasDepartmentAccess = (departmentSlug) =>
            isAll ||
            (user.access?.departments || []).some(
                (access) => access.departmentSlug === departmentSlug,
            );

        return {
            user,
            isAll,
            hasModuleAccess,
            hasDepartmentAccess,
        };
    }
    function publishAuthReady(user) {
        window.currentUser = user;
        window.auth = buildAuthContext(user);

        window.dispatchEvent(
            new CustomEvent('auth-ready', {
                detail: window.auth,
            }),
        );
    }

    function canReadAnnouncements() {
        return Boolean(window.auth?.hasModuleAccess?.('announcements', 'read'));
    }

    function isCurrentUserAnnouncement(announcement) {
        const currentUserId = window.currentUser?.id || window.auth?.user?.id;
        return Boolean(
            currentUserId &&
                announcement?.created_by &&
                String(announcement.created_by) === String(currentUserId),
        );
    }

    function canReadLaser() {
        return Boolean(
            window.auth?.hasModuleAccess?.('laser', 'read') ||
                window.auth?.hasDepartmentAccess?.('laser'),
        );
    }

    function canReadProjects() {
        return Boolean(window.auth?.hasModuleAccess?.('projects', 'read'));
    }

    async function init() {
        try {
            const res = await fetch('/api/auth/me');
            const data = await res.json();

            if (data.user) {
                publishAuthReady(data.user);

                renderUser(data.user);

                if (canReadAnnouncements()) checkAnnouncements();
                if (canReadLaser()) checkLaserOrders();
                if (canReadProjects()) checkTaskUnread();
                return;
            }

            window.currentUser = null;
            window.auth = null;

            window.dispatchEvent(
                new CustomEvent('auth-ready', {
                    detail: null,
                }),
            );
        } catch (e) {
            console.error('Auth widget error', e);

            window.currentUser = null;
            window.auth = null;

            window.dispatchEvent(
                new CustomEvent('auth-ready', {
                    detail: null,
                }),
            );
        }
    }

    async function checkAnnouncements() {
        if (!canReadAnnouncements()) return;

        try {
            const res = await fetch('/api/announcements/unread-count');
            const data = await res.json();

            updateBadge(data.count);

            if (data.count > 0) {
                // If there are unread announcements, maybe show the first one automatically
                // But only if we are not on a page that might be disrupted
                if (!sessionStorage.getItem('announcement-shown-this-session')) {
                    showNextAnnouncement();
                    sessionStorage.setItem('announcement-shown-this-session', 'true');
                }
            }
        } catch (e) {
            console.error('Error checking announcements', e);
        }
    }

    async function checkLaserOrders() {
        if (!canReadLaser()) return;

        try {
            const response = await fetch('/api/laser/unread-count');
            if (!response.ok) throw new Error('Failed to fetch unread laser orders');

            const data = await response.json();
            const badge = document.getElementById('unread-laser-count');
            if (badge) {
                if (data.count > 0) {
                    badge.innerText = data.count;
                    badge.style.display = 'block';
                } else {
                    badge.style.display = 'none';
                }
            }
        } catch (e) {
            console.error('Error checking laser orders', e);
        }
    }

    async function showNextAnnouncement() {
        if (!canReadAnnouncements()) return;

        try {
            const res = await fetch('/api/announcements/unread');
            const announcements = await res.json();

            if (announcements.length > 0) {
                currentAnnouncement = announcements[0];
                displayAnnouncement(currentAnnouncement);
            }
        } catch (e) {
            console.error('Error fetching unread announcements', e);
        }
    }

    function displayAnnouncement(ann) {
        const date = new Date(ann.created_at).toLocaleString();
        modalBody.innerHTML = `
            <div class="ann-meta">
                <span>Autor: <strong>${ann.creator_name || 'System'}</strong></span>
                <span>${date}</span>
            </div>
            <div class="ann-content">
                <h2 style="margin-bottom: 15px;">${ann.title}</h2>
                ${ann.content}
            </div>
        `;
        modalOverlay.classList.add('visible');
    }

    function updateBadge(count) {
        let badge = document.getElementById('announcement-badge');
        if (!badge) {
            badge = document.createElement('div');
            badge.id = 'announcement-badge';
            badge.className = 'announcement-badge hidden';
            badge.title = 'Nieprzeczytane ogłoszenia';
            badge.addEventListener('click', () => showNextAnnouncement());
            container.insertBefore(badge, container.firstChild);
        }

        if (count > 0) {
            badge.innerText = count;
            badge.classList.remove('hidden');
        } else {
            badge.classList.add('hidden');
        }

        const dashboardBadge = document.getElementById('unread-ann-count');
        if (dashboardBadge) {
            if (count > 0) {
                dashboardBadge.textContent = count;
                dashboardBadge.style.display = 'block';
            } else {
                dashboardBadge.style.display = 'none';
            }
        }
    }

    function setAnnouncementActionButtonsDisabled(isDisabled, label) {
        [laterBtn, readAllBtn, readBtn].forEach((button) => {
            if (button) button.disabled = isDisabled;
        });
        if (label && readAllBtn) readAllBtn.textContent = label;
    }

    async function refreshAnnouncementBadge() {
        const res = await fetch('/api/announcements/unread-count');
        if (!res.ok) throw new Error('Failed to refresh unread announcement count');
        const data = await res.json();
        updateBadge(data.count);
        return data.count || 0;
    }

    function updateTaskBadge(count) {
        let badge = document.getElementById('task-badge');
        if (!badge) {
            badge = document.createElement('div');
            badge.id = 'task-badge';
            badge.className = 'task-badge hidden';
            badge.title = 'Nieodczytane zadania';
            badge.addEventListener('click', () => {
                window.location.href = '/dzialy/projekty/projekty.html';
            });
            container.insertBefore(badge, container.firstChild);
        }

        if (count > 0) {
            badge.innerText = count > 99 ? '99+' : count;
            badge.classList.remove('hidden');
        } else {
            badge.classList.add('hidden');
        }

        // Also highlight "Moje Projekty" in dropdown
        const projectsItem = document.getElementById('auth-projects');
        if (projectsItem) {
            if (count > 0) {
                projectsItem.classList.add('tasks-unread');
            } else {
                projectsItem.classList.remove('tasks-unread');
            }
        }
    }

    async function checkTaskUnread() {
        if (!canReadProjects()) return;

        try {
            const res = await fetch('/api/projects/tasks/unread-counts');
            const unreadCounts = await res.json();
            let totalUnread = 0;
            Object.values(unreadCounts).forEach((count) => {
                totalUnread += count;
            });
            updateTaskBadge(totalUnread);
        } catch (e) {
            console.error('Error checking task unread:', e);
        }
    }

    function renderUser(user) {
        container.style.display = 'flex';

        const initial = user.username.charAt(0).toUpperCase();
        const avatarHtml = user.avatar
            ? `<img src="${user.avatar}" style="width: 100%; height: 100%; border-radius: 50%; object-fit: cover;">`
            : initial;

        container.innerHTML = `
            <div class="auth-btn" id="auth-main-btn">
                <div class="auth-avatar">${avatarHtml}</div>
                <span>${user.username}</span>
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>
            </div>
            <div class="auth-dropdown" id="auth-dropdown">
                <div class="auth-item" style="cursor: default; font-size: 12px; color: #94a3b8; padding-bottom: 5px;">
                    Dział: ${user.department || '-'}
                </div>
                <div class="auth-item" id="auth-projects">Moje Projekty</div>
                <div class="auth-item" id="auth-settings">Ustawienia</div>
                <div class="auth-item" id="auth-motivation" style="color: #6366f1; font-weight: 600;">Brak Motywacji i chęci do pracy?</div>
                <div class="auth-item logout" id="auth-logout">Wyloguj się</div>
            </div>
        `;

        document.body.appendChild(container);

        // Re-attach elements after innerHTML
        const btn = document.getElementById('auth-main-btn');
        const dropdown = document.getElementById('auth-dropdown');
        const logoutBtn = document.getElementById('auth-logout');
        const settingsBtn = document.getElementById('auth-settings');
        const motivationBtn = document.getElementById('auth-motivation');
        const projectsBtn = document.getElementById('auth-projects');

        let isOpen = false;

        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            isOpen = !isOpen;
            dropdown.classList.toggle('visible', isOpen);
        });

        document.addEventListener('click', () => {
            if (isOpen) {
                isOpen = false;
                dropdown.classList.remove('visible');
            }
        });

        if (projectsBtn) {
            projectsBtn.addEventListener('click', () => {
                window.location.href = '/dzialy/projekty/projekty.html';
            });
        }

        if (settingsBtn) {
            settingsBtn.addEventListener('click', () => {
                window.location.href = '/ustawienia/index.html';
            });
        }

        if (motivationBtn) {
            motivationBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                showMotivationToast();
                isOpen = false;
                dropdown.classList.remove('visible');
            });
        }

        logoutBtn.addEventListener('click', async () => {
            await fetch('/api/auth/logout', { method: 'POST' });
            window.location.href = '/logowanie/index.html';
        });

        if (canReadAnnouncements()) {
            setInterval(checkAnnouncements, 5 * 60 * 1000);
        }

        // Global refresh function
        window.refreshAuthWidget = init;
    }

    // Modal Events
    closeBtn.addEventListener('click', () => modalOverlay.classList.remove('visible'));
    laterBtn.addEventListener('click', () => modalOverlay.classList.remove('visible'));

    readBtn.addEventListener('click', async () => {
        if (!currentAnnouncement) return;

        try {
            readBtn.disabled = true;
            const readRes = await fetch(`/api/announcements/${currentAnnouncement.id}/read`, { method: 'POST' });
            if (!readRes.ok) throw new Error('Failed to mark announcement as read');
            modalOverlay.classList.remove('visible');

            // Re-check count and show next if any
            const count = await refreshAnnouncementBadge();

            if (count > 0) {
                setTimeout(showNextAnnouncement, 500);
            }
        } catch (e) {
            console.error('Error marking as read', e);
        } finally {
            readBtn.disabled = false;
        }
    });

    readAllBtn.addEventListener('click', async () => {
        try {
            setAnnouncementActionButtonsDisabled(true, 'Oznaczanie...');
            const res = await fetch('/api/announcements/read-all', { method: 'POST' });
            if (!res.ok) throw new Error('Failed to mark all announcements as read');

            currentAnnouncement = null;
            modalOverlay.classList.remove('visible');
            await refreshAnnouncementBadge();

            if (window.loadAnnouncements && typeof window.loadAnnouncements === 'function') {
                window.loadAnnouncements();
            }
        } catch (e) {
            console.error('Error marking all announcements as read', e);
        } finally {
            setAnnouncementActionButtonsDisabled(false, 'Oznacz wszystkie zaległe jako przeczytane');
        }
    });

    // Run
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => {
            init();
            initRealtime();
        });
    } else {
        init();
        initRealtime();
    }

    // Real-time updates with Socket.io
    function initRealtime() {
        if (window.annSocket) return;

        loadSharedSocketClient()
            .then(connectSocket)
            .catch((error) => console.error('Announcements real-time failed:', error));
    }

    function loadSharedSocketClient() {
        if (window.appSocketClient?.getSocket) {
            return Promise.resolve(window.appSocketClient);
        }

        const existingScript = document.querySelector('script[src="/components/shared/socket-client.js"]');
        if (existingScript) {
            return new Promise((resolve, reject) => {
                existingScript.addEventListener('load', () => resolve(window.appSocketClient), {
                    once: true,
                });
                existingScript.addEventListener('error', reject, { once: true });
            });
        }

        return new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.src = '/components/shared/socket-client.js';
            script.onload = () => resolve(window.appSocketClient);
            script.onerror = reject;
            document.head.appendChild(script);
        });
    }

    function connectSocket() {
        if (window.annSocket) return;

        window.appSocketClient.getSocket().then((socket) => {
            window.annSocket = socket;

            const subscribeAuthWidget = () => {
                window.appSocketClient.subscribePresence({
                    action: 'enter',
                    page: 'auth-widget',
                    tab: 'all',
                });
            };

            if (socket.connected) {
                subscribeAuthWidget();
            }

            socket.on('connect', () => {
                console.log('Announcements real-time connected');
                subscribeAuthWidget();
            });

            registerRealtimeHandlers(socket);
        });
    }

    function registerRealtimeHandlers(socket) {
        socket.on('new_announcement', (ann) => {
            if (!canReadAnnouncements()) return;
            console.log('New announcement received real-time:', ann);

            if (isCurrentUserAnnouncement(ann)) {
                if (window.loadAnnouncements && typeof window.loadAnnouncements === 'function') {
                    window.loadAnnouncements();
                }
                return;
            }

            // 1. Update the local badge count
            fetch('/api/announcements/unread-count')
                .then((res) => res.json())
                .then((data) => updateBadge(data.count))
                .catch((err) => console.error('Error refreshing unread count:', err));

            // 2. Refresh admin list if we are on admin page
            if (window.loadAnnouncements && typeof window.loadAnnouncements === 'function') {
                window.loadAnnouncements();
            }

            // 3. Show popup for the new announcement
            currentAnnouncement = ann;
            displayAnnouncement(ann);
        });

        socket.on('announcement_deleted', (data) => {
            if (!canReadAnnouncements()) return;
            console.log('Announcement deleted real-time:', data.id);

            // Refresh counts and lists
            checkAnnouncements();
            if (window.loadAnnouncements && typeof window.loadAnnouncements === 'function') {
                window.loadAnnouncements();
            }
        });

        socket.on('laser_update', (data) => {
            if (!canReadLaser()) return;
            console.log('Laser update received:', data);
            checkLaserOrders();
            // Refresh admin list if we are on laser tab
            if (window.loadLaserOrders && typeof window.loadLaserOrders === 'function') {
                const laserTab = document.getElementById('laser-tab');
                if (laserTab && laserTab.classList.contains('active')) {
                    window.loadLaserOrders();
                }
            }
        });

        // Projects real-time updates
        socket.on('projects_task_created', (data) => {
            if (!canReadProjects()) return;
            console.log('[PROJECTS] Task created real-time:', data);
            if (window.refreshProjectsTasks && typeof window.refreshProjectsTasks === 'function') {
                window.refreshProjectsTasks();
            }
            checkTaskUnread();
        });

        socket.on('projects_task_updated', (data) => {
            if (!canReadProjects()) return;
            console.log('[PROJECTS] Task updated real-time:', data);
            if (window.refreshProjectsTasks && typeof window.refreshProjectsTasks === 'function') {
                window.refreshProjectsTasks();
            }
            checkTaskUnread();
        });

        socket.on('projects_task_deleted', (data) => {
            if (!canReadProjects()) return;
            console.log('[PROJECTS] Task deleted real-time:', data);
            if (window.refreshProjectsTasks && typeof window.refreshProjectsTasks === 'function') {
                window.refreshProjectsTasks();
            }
            checkTaskUnread();
        });

        socket.on('projects_task_comment', (data) => {
            if (!canReadProjects()) return;
            console.log('[PROJECTS] Task comment real-time:', data);
            if (window.refreshProjectsTasks && typeof window.refreshProjectsTasks === 'function') {
                window.refreshProjectsTasks();
            }
            if (
                window.refreshProjectsTaskDetail &&
                typeof window.refreshProjectsTaskDetail === 'function'
            ) {
                window.refreshProjectsTaskDetail(data.taskId);
            }
            checkTaskUnread();
        });

        // Tickets real-time updates
        socket.on('tickets_update', (data) => {
            console.log('[TICKETS] Tickets update real-time:', data);
            if (window.loadReports && typeof window.loadReports === 'function') {
                window.loadReports();
            }
            if (window.refreshTicketsWidget && typeof window.refreshTicketsWidget === 'function') {
                window.refreshTicketsWidget();
            }
        });
    }

    function showMotivationToast() {
        let toast = document.getElementById('motivation-toast');
        if (!toast) {
            toast = document.createElement('div');
            toast.id = 'motivation-toast';
            toast.className = 'motivation-toast';
            toast.innerHTML = `
                <img src="/assets/shared/auth-motivation.png" class="motivation-img" alt="Kierownik">
                <span class="motivation-text">Działaj działaj, kierownik obserwuje!</span>
            `;
            document.body.appendChild(toast);
        }

        // Show toast
        setTimeout(() => toast.classList.add('visible'), 50);

        // Hide toast after 4 seconds
        setTimeout(() => {
            toast.classList.remove('visible');
        }, 4000);
    }

    // Export functions for external use
    window.updateTaskBadge = updateTaskBadge;
    window.checkTaskUnread = checkTaskUnread;
})();
