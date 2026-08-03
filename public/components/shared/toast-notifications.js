(function () {
    if (window.__appToastsInitialized) return;
    window.__appToastsInitialized = true;

    const TOAST_CONTAINER_ID = 'app-toast-container';
    const HISTORY_KEY = 'notificationHistory';
    const UNREAD_KEY = 'brakiUnreadCount';
    const MAX_VISIBLE_TOASTS = 4;

    const variants = {
        info: { icon: 'i', color: '#2563eb', background: '#ffffff' },
        success: { icon: '✓', color: '#10b981', background: '#ffffff' },
        error: { icon: '!', color: '#ef4444', background: '#ffffff' },
        warning: { icon: '!', color: '#d97706', background: '#fffbeb' },
        conflict: { icon: '!', color: '#d97706', background: '#fffbeb' },
        forbidden: { icon: '!', color: '#dc2626', background: '#fef2f2' },
    };

    let container = null;
    let assignedDept = null;
    let socket = null;
    let isSocketConnected = false;
    let externalChangeToastElement = null;
    let activeDialog = null;
    const pendingAlertToasts = [];
    const pendingDialogs = [];
    const forbiddenToastTimestamps = new Map();

    function init() {
        injectStyles();
        ensureToastContainer();
        installFetchForbiddenHandler();
        if (shouldEnableNotificationPanel()) {
            injectNotificationPanel();
            loadIdentity();
            updateCounterUI(readUnreadCount());
            renderHistory();
            connectNotificationsSocket();
        }
        flushPendingAlertToasts();
    }

    function shouldEnableNotificationPanel() {
        return !window.location.pathname.includes('/logowanie/');
    }

    function injectStyles() {
        if (document.getElementById('app-toast-styles')) return;

        const style = document.createElement('style');
        style.id = 'app-toast-styles';
        style.textContent = `
            #${TOAST_CONTAINER_ID} {
                position: fixed;
                bottom: 20px;
                left: 50%;
                transform: translateX(-50%);
                z-index: 100000;
                display: flex;
                flex-direction: column-reverse;
                gap: 10px;
                font-family: Inter, Segoe UI, Roboto, Helvetica, Arial, sans-serif;
                pointer-events: none;
            }

            .app-toast {
                width: min(360px, calc(100vw - 32px));
                min-height: 56px;
                padding: 14px 16px;
                background: #ffffff;
                border-left: 4px solid #2563eb;
                border-radius: 8px;
                box-shadow: 0 14px 28px rgba(15, 23, 42, 0.16);
                color: #1f2937;
                opacity: 0;
                transform: translateY(18px);
                transition: opacity 0.25s ease, transform 0.25s ease;
                display: grid;
                grid-template-columns: 26px 1fr;
                gap: 10px;
                cursor: pointer;
                pointer-events: auto;
                position: relative;
                overflow: hidden;
            }

            .app-toast.show {
                opacity: 1;
                transform: translateY(0);
            }

            .app-toast.app-toast-center {
                position: fixed;
                bottom: 24px;
                left: 50%;
                z-index: 100010;
                width: min(480px, calc(100vw - 32px));
                transform: translate(-50%, 18px);
                box-shadow: 0 28px 64px rgba(15, 23, 42, 0.28);
            }

            .app-toast.app-toast-center.show {
                transform: translate(-50%, 0);
            }

            .app-toast-icon {
                width: 24px;
                height: 24px;
                border-radius: 999px;
                color: #ffffff;
                display: inline-flex;
                align-items: center;
                justify-content: center;
                font-size: 13px;
                font-weight: 800;
                line-height: 1;
                margin-top: 1px;
            }

            .app-toast-title {
                font-size: 14px;
                line-height: 1.3;
                font-weight: 700;
                margin: 0 0 3px;
            }

            .app-toast-message {
                font-size: 13px;
                line-height: 1.4;
                color: #4b5563;
                overflow-wrap: anywhere;
            }

            .app-toast-progress {
                position: absolute;
                left: 0;
                bottom: 0;
                height: 3px;
                width: 100%;
                background: #2563eb;
                animation: app-toast-progress var(--toast-duration, 5s) linear forwards;
            }

            @keyframes app-toast-progress {
                from { width: 100%; }
                to { width: 0%; }
            }

            #app-overlay-dock {
                position: fixed;
                left: 20px;
                bottom: 20px;
                z-index: 100000;
                display: flex;
                align-items: flex-end;
                gap: 10px;
                padding: 8px;
                border: 1px solid rgba(226, 232, 240, 0.92);
                border-radius: 20px;
                background: rgba(255, 255, 255, 0.86);
                box-shadow: 0 18px 42px rgba(15, 23, 42, 0.16);
                backdrop-filter: blur(18px);
                -webkit-backdrop-filter: blur(18px);
            }

            #notification-bell-container {
                position: relative;
                z-index: 1;
            }

            #notification-bell-btn {
                width: 52px;
                height: 52px;
                border-radius: 16px;
                background: linear-gradient(135deg, #2563eb, #4f46e5);
                color: #ffffff;
                display: flex;
                align-items: center;
                justify-content: center;
                font-size: 20px;
                box-shadow: 0 10px 24px rgba(37, 99, 235, 0.32);
                transition: transform 0.18s ease, box-shadow 0.18s ease;
                position: relative;
                cursor: pointer;
            }

            #notification-bell-btn:hover {
                transform: translateY(-2px);
                box-shadow: 0 14px 28px rgba(37, 99, 235, 0.38);
            }

            #notification-counter-badge {
                position: absolute;
                top: -6px;
                right: -6px;
                min-width: 20px;
                height: 20px;
                padding: 0 5px;
                border-radius: 50%;
                background: #ef4444;
                color: #ffffff;
                font-size: 12px;
                line-height: 20px;
                font-weight: 700;
                text-align: center;
                border: 2px solid #ffffff;
                display: none;
            }

            #global-notification-panel {
                position: fixed;
                bottom: 94px;
                left: 20px;
                width: min(390px, calc(100vw - 40px));
                max-height: min(520px, calc(100vh - 120px));
                background: rgba(255, 255, 255, 0.96);
                border: 1px solid rgba(226, 232, 240, 0.95);
                border-radius: 18px;
                box-shadow: 0 24px 56px rgba(15, 23, 42, 0.2);
                z-index: 100000;
                display: none;
                flex-direction: column;
                overflow: hidden;
                font-family: Inter, Segoe UI, Roboto, Helvetica, Arial, sans-serif;
                backdrop-filter: blur(18px);
                -webkit-backdrop-filter: blur(18px);
            }

            #global-notification-header {
                padding: 14px 16px;
                border-bottom: 1px solid #e2e8f0;
                display: flex;
                justify-content: space-between;
                align-items: center;
                background: linear-gradient(180deg, #ffffff, #f8fafc);
                color: #0f172a;
            }

            #global-notification-header strong {
                font-size: 0.95rem;
            }

            #clear-notifications-btn {
                background: #fff1f2;
                color: #be123c;
                border: 1px solid #ffe4e6;
                padding: 6px 10px;
                border-radius: 999px;
                font-size: 12px;
                cursor: pointer;
                font-weight: 700;
                transition: background 0.18s ease, transform 0.18s ease;
            }

            #clear-notifications-btn:hover {
                background: #ffe4e6;
                transform: translateY(-1px);
            }

            #global-notification-list {
                max-height: 430px;
                overflow-y: auto;
                padding: 8px;
            }

            .notification-item {
                padding: 12px;
                border: 1px solid transparent;
                border-radius: 12px;
                cursor: pointer;
                background: #ffffff;
                transition: background 0.18s ease, border-color 0.18s ease, transform 0.18s ease;
            }

            .notification-item.unread {
                background: #eff6ff;
                border-color: #bfdbfe;
            }

            .notification-item:hover {
                background: #f8fafc;
                border-color: #e2e8f0;
                transform: translateX(2px);
            }

            .notification-title {
                font-size: 13px;
                font-weight: 700;
                color: #1f2937;
                margin-bottom: 4px;
            }

            .notification-time {
                float: right;
                font-weight: 400;
                color: #9ca3af;
                font-size: 11px;
                margin-left: 8px;
            }

            .notification-message {
                font-size: 12px;
                color: #4b5563;
            }

            .app-dialog-backdrop {
                position: fixed;
                inset: 0;
                z-index: 100020;
                display: flex;
                align-items: center;
                justify-content: center;
                padding: 18px;
                background: rgba(15, 23, 42, 0.5);
                font-family: Inter, Segoe UI, Roboto, Helvetica, Arial, sans-serif;
                opacity: 0;
                transition: opacity 0.18s ease;
            }

            .app-dialog-backdrop.visible {
                opacity: 1;
            }

            .app-dialog {
                width: min(430px, 100%);
                border: 1px solid rgba(226, 232, 240, 0.95);
                border-radius: 8px;
                background: #ffffff;
                box-shadow: 0 24px 56px rgba(15, 23, 42, 0.28);
                color: #0f172a;
                transform: translateY(10px) scale(0.98);
                transition: transform 0.18s ease;
                overflow: hidden;
            }

            .app-dialog-backdrop.visible .app-dialog {
                transform: translateY(0) scale(1);
            }

            .app-dialog-header {
                display: flex;
                align-items: center;
                gap: 10px;
                padding: 16px 18px 10px;
            }

            .app-dialog-icon {
                width: 32px;
                height: 32px;
                border-radius: 999px;
                display: inline-flex;
                align-items: center;
                justify-content: center;
                flex: 0 0 auto;
                background: #eff6ff;
                color: #2563eb;
                font-size: 17px;
                font-weight: 800;
                line-height: 1;
            }

            .app-dialog-title {
                margin: 0;
                font-size: 16px;
                line-height: 1.3;
                font-weight: 800;
            }

            .app-dialog-body {
                padding: 0 18px 16px;
            }

            .app-dialog-message {
                margin: 0;
                color: #475569;
                font-size: 14px;
                line-height: 1.5;
                white-space: pre-line;
                overflow-wrap: anywhere;
            }

            .app-dialog-input {
                width: 100%;
                margin-top: 14px;
                padding: 11px 12px;
                border: 1px solid #cbd5e1;
                border-radius: 8px;
                color: #0f172a;
                font: inherit;
                font-size: 14px;
                outline: none;
                transition: border-color 0.18s ease, box-shadow 0.18s ease;
            }

            .app-dialog-input:focus {
                border-color: #2563eb;
                box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.14);
            }

            .app-dialog-actions {
                display: flex;
                justify-content: flex-end;
                gap: 10px;
                padding: 14px 18px 18px;
                background: #f8fafc;
                border-top: 1px solid #e2e8f0;
            }

            .app-dialog-btn {
                min-width: 92px;
                min-height: 38px;
                border: 1px solid transparent;
                border-radius: 8px;
                padding: 8px 14px;
                font: inherit;
                font-size: 13px;
                font-weight: 800;
                cursor: pointer;
                transition: background 0.18s ease, border-color 0.18s ease, transform 0.18s ease;
            }

            .app-dialog-btn:hover {
                transform: translateY(-1px);
            }

            .app-dialog-btn.secondary {
                background: #ffffff;
                border-color: #cbd5e1;
                color: #334155;
            }

            .app-dialog-btn.secondary:hover {
                background: #f1f5f9;
            }

            .app-dialog-btn.primary {
                background: #2563eb;
                border-color: #2563eb;
                color: #ffffff;
                box-shadow: 0 8px 18px rgba(37, 99, 235, 0.24);
            }

            .app-dialog-btn.primary:hover {
                background: #1d4ed8;
                border-color: #1d4ed8;
            }

            @media (max-width: 640px) {
                #app-overlay-dock {
                    left: 10px;
                    bottom: 10px;
                    padding: 6px;
                    gap: 8px;
                    border-radius: 18px;
                }

                #notification-bell-btn {
                    width: 48px;
                    height: 48px;
                    border-radius: 14px;
                }

                #global-notification-panel {
                    left: 10px;
                    bottom: 76px;
                    width: calc(100vw - 20px);
                    max-height: min(460px, calc(100vh - 94px));
                }

                .app-dialog-actions {
                    flex-direction: column-reverse;
                }

                .app-dialog-btn {
                    width: 100%;
                }
            }

            .app-external-change-toast {
                position: fixed;
                top: 82px;
                right: 24px;
                width: min(360px, calc(100vw - 32px));
                z-index: 100001;
                display: grid;
                grid-template-columns: 36px 1fr;
                gap: 12px;
                align-items: flex-start;
                padding: 14px 16px;
                border: 1px solid #bfdbfe;
                border-left: 4px solid #2563eb;
                border-radius: 8px;
                background: #eff6ff;
                color: #1f2937;
                box-shadow: 0 16px 32px rgba(15, 23, 42, 0.18);
                font-family: Inter, Segoe UI, Roboto, Helvetica, Arial, sans-serif;
                opacity: 0;
                transform: translateX(16px);
                pointer-events: none;
                transition: opacity 0.25s ease, transform 0.25s ease;
            }

            .app-external-change-toast.visible {
                opacity: 1;
                transform: translateX(0);
                pointer-events: auto;
            }

            .app-external-change-icon {
                width: 32px;
                height: 32px;
                border-radius: 999px;
                background: #2563eb;
                color: #ffffff;
                display: inline-flex;
                align-items: center;
                justify-content: center;
                font-size: 18px;
                font-weight: 800;
                line-height: 1;
            }

            .app-external-change-title {
                margin: 0 0 4px;
                color: #1e3a8a;
                font-size: 14px;
                line-height: 1.3;
                font-weight: 800;
            }

            .app-external-change-text,
            .app-external-change-meta {
                margin: 0;
                color: #1f2937;
                font-size: 13px;
                line-height: 1.4;
                overflow-wrap: anywhere;
            }

            .app-external-change-meta {
                margin-top: 4px;
                color: #4b5563;
                font-size: 12px;
            }
        `;
        document.head.appendChild(style);
    }

    function ensureToastContainer() {
        container = document.getElementById(TOAST_CONTAINER_ID);
        if (container) return container;

        container = document.createElement('div');
        container.id = TOAST_CONTAINER_ID;
        document.body.appendChild(container);
        return container;
    }

    function enqueueDialog(options) {
        return new Promise((resolve) => {
            pendingDialogs.push({ options, resolve });
            showNextDialog();
        });
    }

    function showNextDialog() {
        if (activeDialog || !pendingDialogs.length) return;
        if (!document.body) {
            document.addEventListener('DOMContentLoaded', showNextDialog, { once: true });
            return;
        }

        activeDialog = pendingDialogs.shift();
        renderDialog(activeDialog);
    }

    function renderDialog(request) {
        const { options, resolve } = request;
        const backdrop = document.createElement('div');
        backdrop.className = 'app-dialog-backdrop';
        backdrop.setAttribute('role', 'presentation');

        const dialog = document.createElement('div');
        dialog.className = 'app-dialog';
        dialog.setAttribute('role', 'dialog');
        dialog.setAttribute('aria-modal', 'true');
        dialog.setAttribute('aria-labelledby', 'app-dialog-title');
        dialog.setAttribute('aria-describedby', 'app-dialog-message');

        const header = document.createElement('div');
        header.className = 'app-dialog-header';

        const icon = document.createElement('div');
        icon.className = 'app-dialog-icon';
        icon.textContent = options.type === 'prompt' ? '?' : '!';

        const title = document.createElement('h2');
        title.id = 'app-dialog-title';
        title.className = 'app-dialog-title';
        title.textContent = options.title;

        const body = document.createElement('div');
        body.className = 'app-dialog-body';

        const message = document.createElement('p');
        message.id = 'app-dialog-message';
        message.className = 'app-dialog-message';
        message.textContent = options.message;

        const actions = document.createElement('div');
        actions.className = 'app-dialog-actions';

        const cancelBtn = document.createElement('button');
        cancelBtn.type = 'button';
        cancelBtn.className = 'app-dialog-btn secondary';
        cancelBtn.textContent = options.cancelText;

        const confirmBtn = document.createElement('button');
        confirmBtn.type = 'button';
        confirmBtn.className = 'app-dialog-btn primary';
        confirmBtn.textContent = options.confirmText;

        let input = null;
        if (options.type === 'prompt') {
            input = document.createElement('input');
            input.className = 'app-dialog-input';
            input.type = 'text';
            input.value = options.defaultValue;
            body.append(message, input);
        } else {
            body.appendChild(message);
        }

        header.append(icon, title);
        if (options.type === 'alert') {
            actions.appendChild(confirmBtn);
        } else {
            actions.append(cancelBtn, confirmBtn);
        }
        dialog.append(header, body, actions);
        backdrop.appendChild(dialog);
        document.body.appendChild(backdrop);

        const close = (value) => {
            document.removeEventListener('keydown', handleKeydown);
            backdrop.classList.remove('visible');
            window.setTimeout(() => {
                if (backdrop.parentElement) backdrop.remove();
                activeDialog = null;
                resolve(value);
                showNextDialog();
            }, 180);
        };

        const confirmValue = () => {
            close(options.type === 'prompt' ? input.value : true);
        };

        const cancelValue = () => {
            close(options.type === 'prompt' ? null : false);
        };

        const handleKeydown = (event) => {
            if (event.key === 'Escape') {
                event.preventDefault();
                cancelValue();
                return;
            }
            if (event.key === 'Enter' && (options.type !== 'prompt' || document.activeElement === input)) {
                event.preventDefault();
                confirmValue();
            }
        };

        if (options.type !== 'alert') {
            cancelBtn.addEventListener('click', cancelValue);
        }
        confirmBtn.addEventListener('click', confirmValue);
        backdrop.addEventListener('click', (event) => {
            if (event.target === backdrop) {
                if (options.type === 'alert') confirmValue();
                else cancelValue();
            }
        });
        document.addEventListener('keydown', handleKeydown);

        requestAnimationFrame(() => backdrop.classList.add('visible'));
        window.setTimeout(() => (input || confirmBtn).focus(), 50);
        if (input) input.select();
    }

    function normalizeDialogMessage(message) {
        return String(message ?? '');
    }

    function showConfirmDialog(message, options = {}) {
        return enqueueDialog({
            type: 'confirm',
            title: options.title || 'Potwierdzenie',
            message: normalizeDialogMessage(message),
            confirmText: options.confirmText || 'Potwierdź',
            cancelText: options.cancelText || 'Anuluj',
        });
    }

    function showAlertDialog(message, options = {}) {
        return enqueueDialog({
            type: 'alert',
            title: options.title || 'Informacja',
            message: normalizeDialogMessage(message),
            confirmText: options.confirmText || 'OK',
            cancelText: '',
        });
    }

    function showPromptDialog(message, defaultValue = '', options = {}) {
        return enqueueDialog({
            type: 'prompt',
            title: options.title || 'Wpisz wartość',
            message: normalizeDialogMessage(message),
            defaultValue: String(defaultValue ?? ''),
            confirmText: options.confirmText || 'OK',
            cancelText: options.cancelText || 'Anuluj',
        });
    }

    function ensureOverlayDock() {
        let dock = document.getElementById('app-overlay-dock');
        if (dock) return dock;

        dock = document.createElement('div');
        dock.id = 'app-overlay-dock';
        document.body.appendChild(dock);
        return dock;
    }

    function injectNotificationPanel() {
        if (document.getElementById('notification-bell-container')) return;

        const bellContainer = document.createElement('div');
        bellContainer.id = 'notification-bell-container';
        bellContainer.innerHTML = `
            <div id="notification-bell-btn" aria-label="Powiadomienia" role="button" tabindex="0">
                🔔
                <span id="notification-counter-badge">0</span>
            </div>
        `;
        ensureOverlayDock().appendChild(bellContainer);

        const panel = document.createElement('div');
        panel.id = 'global-notification-panel';
        panel.style.display = localStorage.getItem('notificationPanelOpen') === 'true' ? 'flex' : 'none';
        panel.innerHTML = `
            <div id="global-notification-header">
                <strong>Powiadomienia</strong>
                <button id="clear-notifications-btn" type="button">Wyczyść</button>
            </div>
            <div id="global-notification-list"></div>
        `;
        document.body.appendChild(panel);

        const bell = document.getElementById('notification-bell-btn');
        bell.addEventListener('click', toggleNotificationPanel);
        bell.addEventListener('keydown', (event) => {
            if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                toggleNotificationPanel();
            }
        });

        document
            .getElementById('clear-notifications-btn')
            .addEventListener('click', clearAllNotifications);

        document.addEventListener('click', (event) => {
            const currentPanel = document.getElementById('global-notification-panel');
            const currentBell = document.getElementById('notification-bell-container');
            if (
                currentPanel &&
                currentBell &&
                currentPanel.style.display !== 'none' &&
                !currentPanel.contains(event.target) &&
                !currentBell.contains(event.target)
            ) {
                currentPanel.style.display = 'none';
                localStorage.setItem('notificationPanelOpen', 'false');
            }
        });
    }

    function getCurrentDepartment() {
        const path = window.location.pathname;
        if (path.includes('/progi/')) return 'progi';
        if (path.includes('/magazyn/')) return 'magazyn';
        if (path.includes('/laser/')) return 'laser';
        if (path.includes('/ss/')) return 'ss';
        if (path.includes('/blotniki/')) return 'blotniki';
        if (path.includes('/opaski/')) return 'opaski';
        return null;
    }

    function loadIdentity() {
        fetch('/api/my-identity', { credentials: 'same-origin' })
            .then((response) => (response.ok ? response.json() : null))
            .then((data) => {
                assignedDept = data?.department || null;
            })
            .catch(() => {});
    }

    function connectNotificationsSocket() {
        if (isSocketConnected || !window.appSocketClient?.getSocket) return;

        window.appSocketClient
            .getSocket()
            .then((sharedSocket) => {
                socket = sharedSocket;
                if (isSocketConnected) return;
                isSocketConnected = true;
                socket.on('department_notification', handleDepartmentNotification);
            })
            .catch((error) => {
                console.error('Notification System: Shared socket failed:', error);
            });
    }

    function handleDepartmentNotification(data) {
        window.dispatchEvent(new CustomEvent('global_notification', { detail: data }));
        if (isOwnNotification(data)) return;

        const currentDept = getCurrentDepartment();
        if (data.type === 'new_warehouse_order') {
            const order = data.order || {};
            showNotificationToast({
                title: 'Nowe zamówienie na magazynie',
                message: buildPlainDetailsMessage(order.name || 'Bez nazwy', order.company || ''),
                icon: '📦',
                variant: 'info',
                link: '/dzialy/magazyn/warehouse-orders.html',
                saveInHistory: true,
            });
            incrementUnreadCounter();
            return;
        }

        if (
            data.type === 'department_order_completed_for_warehouse' ||
            data.type === 'department_order_ready_for_warehouse'
        ) {
            const isAssigned = assignedDept && data.department === assignedDept;
            const isViewing = currentDept && data.department === currentDept;
            if (data.department && data.department !== 'all' && !isAssigned && !isViewing) return;

            const order = data.order || {};
            const sourceDepartment = data.sourceDepartment || '';
            const orderName = order.name || order.sourceWarehouseOrderNumber || order.id || 'Bez nazwy';
            showNotificationToast({
                title: data.title || 'Zamówienie działowe ukończone',
                message: data.message || `Zamówienie ${orderName} zostało ukończone dla działu ${sourceDepartment}`,
                icon: '✓',
                variant: 'success',
                link: data.warehouseOrderId
                    ? `/dzialy/magazyn/warehouse-order-detail.html?id=${encodeURIComponent(data.warehouseOrderId)}`
                    : '/dzialy/magazyn/warehouse-orders.html',
                saveInHistory: true,
            });
            incrementUnreadCounter();
            return;
        }

        if (data.department && data.department !== 'all') {
            const isAssigned = assignedDept && data.department === assignedDept;
            const isViewing = currentDept && data.department === currentDept;
            if (!isAssigned && !isViewing) return;
        }

        if (data.type === 'shortage_added') {
            const shortage = data.shortage || {};
            showNotificationToast({
                title: buildPlainDetailsMessage('Zgłoszono Brak', shortage.model || ''),
                message: shortage.skuCode || '',
                icon: '🔔',
                variant: 'info',
                link: currentDept ? `/dzialy/${currentDept}/braki.html?highlight=${shortage.id}` : '',
                saveInHistory: true,
            });
            incrementUnreadCounter();
        } else if (data.type === 'shortage_completed') {
            const shortage = data.shortage || {};
            showNotificationToast({
                title: 'Brak zarchiwizowany',
                message: data.message || buildPlainDetailsMessage(
                    `Brak produktu ${data.productLabel || shortage.skuCode || shortage.model || ''} został ukończony i przeniesiony do archiwum przez`,
                    data.completedBy || 'nieznanego użytkownika',
                ),
                icon: '✓',
                variant: 'success',
                position: 'center',
                duration: 7000,
                link: data.department ? `/dzialy/${data.department}/braki_archive.html` : '',
                saveInHistory: true,
            });
            incrementUnreadCounter();
        } else if (data.type === 'new_menu_order') {
            const order = data.order || {};
            const dept = data.department || currentDept;
            showNotificationToast({
                title: 'Nowe zamówienie hurtowe',
                message: buildPlainDetailsMessage(order.name || 'Bez nazwy', order.company || ''),
                icon: '📦',
                variant: 'info',
                link: dept ? `/dzialy/${dept}/menu.html?highlight=${order.id}` : '',
                saveInHistory: true,
            });
            incrementUnreadCounter();
        } else if (data.type === 'new_braki_product') {
            const product = data.product || {};
            const dept = data.department || currentDept;
            showNotificationToast({
                title: data.title || buildPlainDetailsMessage('Zgłoszono Brak', product.Nazwa || 'Nowy produkt'),
                message: data.message || buildPlainDetailsMessage(
                    product.Wymiar || '',
                    `Sztuk: ${product.Sztuki || 1}`,
                ),
                icon: '🔔',
                variant: 'warning',
                link: dept ? `/dzialy/${dept}/braki.html?highlight=${product.id}` : '',
                saveInHistory: true,
            });
            incrementUnreadCounter();
        }
    }

    function isOwnNotification(data) {
        const clientId = window.appSocketClient?.getClientId?.();
        return Boolean(clientId && data?.sourceClientId && String(data.sourceClientId) === String(clientId));
    }

    function buildPlainDetailsMessage(primary, secondary) {
        return [primary, secondary]
            .map((part) => String(part || '').trim())
            .filter(Boolean)
            .join(' - ');
    }

    function showNotificationToast(options) {
        const settings = normalizeToastOptions(options);
        const variant = variants[settings.variant] || variants.info;
        trimVisibleToasts();
        const toast = document.createElement('div');
        toast.className = 'app-toast';
        if (settings.position === 'center') {
            toast.classList.add('app-toast-center');
        }
        toast.setAttribute('role', settings.variant === 'error' || settings.variant === 'forbidden' ? 'alert' : 'status');
        toast.style.borderLeftColor = variant.color;
        toast.style.background = variant.background;
        toast.style.setProperty('--toast-duration', `${settings.duration}ms`);

        const icon = document.createElement('div');
        icon.className = 'app-toast-icon';
        icon.style.background = variant.color;
        icon.textContent = settings.icon || variant.icon;

        const content = document.createElement('div');
        const title = document.createElement('div');
        title.className = 'app-toast-title';
        title.textContent = settings.title;

        const message = document.createElement('div');
        message.className = 'app-toast-message';
        if (settings.allowHtml) {
            message.innerHTML = settings.message;
        } else {
            message.textContent = settings.message;
        }

        const progress = document.createElement('div');
        progress.className = 'app-toast-progress';
        progress.style.background = variant.color;

        content.append(title, message);
        toast.append(icon, content, progress);

        if (settings.link) {
            toast.addEventListener('click', () => {
                window.location.href = settings.link;
                removeToast(toast);
            });
        } else {
            toast.addEventListener('click', () => removeToast(toast));
        }

        if (settings.position === 'center') {
            document.body.appendChild(toast);
        } else {
            ensureToastContainer().appendChild(toast);
        }
        requestAnimationFrame(() => toast.classList.add('show'));

        window.setTimeout(() => removeToast(toast), settings.duration);

        if (settings.saveInHistory) {
            addToHistory(settings.title, settings.message, settings.link, settings.variant);
        }

        return toast;
    }

    function trimVisibleToasts() {
        const toasts = Array.from(document.querySelectorAll('.app-toast'))
            .filter((toast) => !toast.dataset.removing);
        const excess = toasts.length - MAX_VISIBLE_TOASTS + 1;
        if (excess <= 0) return;
        toasts.slice(0, excess).forEach(removeToast);
    }

    function normalizeToastOptions(options) {
        if (typeof options === 'string') {
            const settings = {
                title: options,
                message: '',
                variant: 'info',
                duration: 0,
                link: '',
                icon: '',
                allowHtml: false,
                saveInHistory: false,
                position: '',
            };
            settings.duration = estimateToastDuration(settings);
            return settings;
        }

        const variant = options.variant || options.type || 'info';
        const settings = {
            title: options.title || defaultTitle(variant),
            message: options.message || '',
            variant,
            duration: options.duration,
            link: options.link || '',
            icon: options.icon || '',
            allowHtml: Boolean(options.allowHtml ?? options.html),
            saveInHistory: Boolean(options.saveInHistory || options.history),
            position: options.position || '',
        };
        settings.duration = estimateToastDuration(settings);
        return settings;
    }

    function estimateToastDuration({ title = '', message = '', allowHtml = false, duration } = {}) {
        const explicitDuration = Number(duration);
        if (Number.isFinite(explicitDuration) && explicitDuration > 0) {
            return Math.max(3000, explicitDuration);
        }

        const messageText = allowHtml ? stripHtml(message) : String(message || '');
        const contentLength = `${title || ''} ${messageText}`.trim().length;
        return Math.max(3000, Math.min(12000, 2200 + contentLength * 45));
    }

    function defaultTitle(variant) {
        if (variant === 'success') return 'Gotowe';
        if (variant === 'error') return 'Błąd';
        if (variant === 'warning') return 'Uwaga';
        if (variant === 'conflict') return 'Konflikt danych';
        if (variant === 'forbidden') return 'Brak uprawnień';
        return 'Informacja';
    }

    function removeToast(toast) {
        if (!toast || toast.dataset.removing) return;
        toast.dataset.removing = 'true';
        toast.classList.remove('show');
        window.setTimeout(() => {
            if (toast.parentElement) toast.remove();
        }, 250);
    }

    function showSaveNotification(success = true, message = null) {
        return showNotificationToast({
            variant: success ? 'success' : classifyErrorVariant(message),
            title: success ? 'Zapisano' : defaultTitle(classifyErrorVariant(message)),
            message: message || (success ? 'Zmiany zapisane pomyślnie.' : 'Błąd zapisywania.'),
            duration: success ? 3000 : 4500,
        });
    }

    function classifyErrorVariant(message) {
        const text = String(message || '').toLowerCase();
        if (text.includes('konflikt') || text.includes('nowsze dane') || text.includes('ktoś inny')) {
            return 'conflict';
        }
        if (text.includes('brak uprawnień') || text.includes('403')) {
            return 'forbidden';
        }
        return 'error';
    }

    function classifyAlertVariant(message) {
        const text = String(message || '').toLowerCase();
        if (
            text.includes('błąd') ||
            text.includes('blad') ||
            text.includes('nie uda') ||
            text.includes('nie można') ||
            text.includes('nie mozna') ||
            text.includes('nie znaleziono') ||
            text.includes('brak uprawnień')
        ) {
            return 'error';
        }
        if (
            text.includes('wybierz') ||
            text.includes('wpisz') ||
            text.includes('podaj') ||
            text.includes('proszę') ||
            text.includes('prosze') ||
            text.includes('musi') ||
            text.includes('wymag')
        ) {
            return 'warning';
        }
        if (
            text.includes('zapis') ||
            text.includes('dodano') ||
            text.includes('dodany') ||
            text.includes('utworz') ||
            text.includes('usuni') ||
            text.includes('zaimportowano') ||
            text.includes('przeniesion') ||
            text.includes('zmienion')
        ) {
            return 'success';
        }
        return 'info';
    }

    function showAlertToast(message) {
        const text = String(message ?? '');
        if (!document.body) {
            pendingAlertToasts.push(text);
            return null;
        }

        const variant = classifyAlertVariant(text);
        return showNotificationToast({
            variant,
            title: defaultTitle(variant),
            message: text,
            duration: variant === 'success' ? 3500 : 5000,
        });
    }

    function flushPendingAlertToasts() {
        while (pendingAlertToasts.length) {
            showAlertToast(pendingAlertToasts.shift());
        }
    }

    function installAlertHandler() {
        if (window.__appToastsAlertWrapped) return;

        window.__appToastsAlertWrapped = true;
        window.alert = showAlertToast;
    }

    function installDialogHandlers() {
        if (window.__appToastsDialogsWrapped) return;

        window.__appToastsDialogsWrapped = true;
        window.confirm = showConfirmDialog;
        window.prompt = showPromptDialog;
    }

    async function handleSaveResponse(response, successMessage = 'Zapisano!', errorMessage = 'Błąd zapisywania!') {
        if (response.ok) {
            showSaveNotification(true, successMessage);
            return true;
        }

        if (response.status === 403) {
            showForbiddenToast(response.url);
            return false;
        }

        showSaveNotification(false, errorMessage);
        return false;
    }

    function showForbiddenToast(url) {
        return showNotificationToast({
            variant: 'forbidden',
            title: 'Brak uprawnień',
            message: 'Nie masz uprawnień do wykonania tej operacji.',
            duration: 5500,
            link: '',
            saveInHistory: false,
            metaUrl: url,
        });
    }

    function showConflictToast(message = 'Dane zostały zmienione w innym miejscu. Pobierz aktualne dane i spróbuj ponownie.') {
        return showNotificationToast({
            variant: 'conflict',
            title: 'Konflikt danych',
            message,
            duration: 5500,
        });
    }

    function ensureExternalChangeToast(title = 'Dane się zmieniły') {
        if (externalChangeToastElement) return externalChangeToastElement;

        const toast = document.createElement('div');
        toast.className = 'app-external-change-toast';
        toast.setAttribute('role', 'status');
        toast.setAttribute('aria-live', 'polite');
        toast.innerHTML = `
            <div class="app-external-change-icon">↻</div>
            <div>
                <p class="app-external-change-title"></p>
                <p class="app-external-change-text"></p>
                <p class="app-external-change-meta"></p>
            </div>
        `;
        document.body.appendChild(toast);
        externalChangeToastElement = toast;
        updateExternalChangeToast({ title });
        return toast;
    }

    function updateExternalChangeToast({ title, message, meta } = {}) {
        const toast = ensureExternalChangeToast(title);
        const titleEl = toast.querySelector('.app-external-change-title');
        const textEl = toast.querySelector('.app-external-change-text');
        const metaEl = toast.querySelector('.app-external-change-meta');

        if (titleEl && title) titleEl.textContent = title;
        if (textEl && message !== undefined) textEl.textContent = message;
        if (metaEl && meta !== undefined) metaEl.textContent = meta;

        return toast;
    }

    function showExternalChangeToast(options = {}) {
        const toast = updateExternalChangeToast(options);
        requestAnimationFrame(() => toast.classList.add('visible'));
        return toast;
    }

    function hideExternalChangeToast() {
        if (!externalChangeToastElement) return;
        externalChangeToastElement.classList.remove('visible');
    }

    function installFetchForbiddenHandler() {
        if (window.__appToastsFetchWrapped || typeof window.fetch !== 'function') return;
        window.__appToastsFetchWrapped = true;

        const originalFetch = window.fetch.bind(window);
        window.fetch = function (...args) {
            return originalFetch(...args).then((response) => {
                if (response.status === 403 && shouldShowForbiddenToast(response.url)) {
                    showForbiddenToast(response.url);
                }
                return response;
            });
        };
    }

    function shouldShowForbiddenToast(url) {
        const now = Date.now();
        const key = url || window.location.pathname;
        const lastShown = forbiddenToastTimestamps.get(key) || 0;
        if (now - lastShown < 5000) return false;
        forbiddenToastTimestamps.set(key, now);
        return true;
    }

    function incrementUnreadCounter() {
        const count = readUnreadCount() + 1;
        localStorage.setItem(UNREAD_KEY, String(count));
        updateCounterUI(count);
    }

    function readUnreadCount() {
        return Number.parseInt(localStorage.getItem(UNREAD_KEY) || '0', 10) || 0;
    }

    function updateCounterUI(count) {
        const badge = document.getElementById('notification-counter-badge');
        if (!badge) return;
        badge.textContent = String(count);
        badge.style.display = count > 0 ? 'block' : 'none';
    }

    function toggleNotificationPanel() {
        const panel = document.getElementById('global-notification-panel');
        if (!panel) return;

        const isHidden = panel.style.display === 'none';
        panel.style.display = isHidden ? 'flex' : 'none';
        localStorage.setItem('notificationPanelOpen', isHidden ? 'true' : 'false');
        if (isHidden) {
            localStorage.setItem(UNREAD_KEY, '0');
            updateCounterUI(0);
            renderHistory();
        }
    }

    function clearAllNotifications() {
        localStorage.setItem(HISTORY_KEY, '[]');
        localStorage.setItem(UNREAD_KEY, '0');
        updateCounterUI(0);
        renderHistory();

        const panel = document.getElementById('global-notification-panel');
        if (panel) {
            panel.style.display = 'none';
            localStorage.setItem('notificationPanelOpen', 'false');
        }
    }

    function addToHistory(title, message, link, type) {
        const history = readHistory();
        history.unshift({
            title,
            message: stripHtml(message),
            link,
            type,
            timestamp: formatTimestamp(new Date()),
            read: false,
        });
        if (history.length > 50) history.pop();
        localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
        renderHistory();
    }

    function readHistory() {
        try {
            return JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
        } catch (error) {
            localStorage.setItem(HISTORY_KEY, '[]');
            return [];
        }
    }

    function renderHistory() {
        const list = document.getElementById('global-notification-list');
        if (!list) return;

        const history = readHistory();
        if (!history.length) {
            list.innerHTML = '<div style="text-align:center;color:#9ca3af;padding:1rem;">Brak powiadomień</div>';
            return;
        }

        list.innerHTML = '';
        history.forEach((item, index) => {
            const row = document.createElement('div');
            row.className = `notification-item ${item.read ? 'read' : 'unread'}`;
            row.addEventListener('click', () => handleHistoryClick(index, item.link));

            const title = document.createElement('div');
            title.className = 'notification-title';
            title.textContent = item.title || 'Powiadomienie';

            const time = document.createElement('span');
            time.className = 'notification-time';
            time.textContent = item.timestamp || '';
            title.appendChild(time);

            const message = document.createElement('div');
            message.className = 'notification-message';
            message.textContent = stripHtml(item.message || '');

            row.append(title, message);
            list.appendChild(row);
        });
    }

    function handleHistoryClick(index, link) {
        const history = readHistory();
        if (history[index]) {
            history[index].read = true;
            localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
            renderHistory();
        }
        if (link) window.location.href = link;
    }

    function formatTimestamp(date) {
        const day = String(date.getDate()).padStart(2, '0');
        const month = String(date.getMonth() + 1).padStart(2, '0');
        const year = date.getFullYear();
        const hours = String(date.getHours()).padStart(2, '0');
        const minutes = String(date.getMinutes()).padStart(2, '0');
        return `${day}.${month}.${year} ${hours}:${minutes}`;
    }

    function escapeHtml(value) {
        return String(value)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    }

    function stripHtml(value) {
        const div = document.createElement('div');
        div.innerHTML = String(value || '');
        return (div.textContent || div.innerText || '').replace(/\s+/g, ' ').trim();
    }

    function legacyShowToast(first, second, third, fourth, fifth) {
        if (third !== undefined || fourth !== undefined || fifth !== undefined) {
            return showNotificationToast({
                icon: first,
                title: second,
                message: third,
                link: fourth,
                variant: fifth === 'orange' ? 'warning' : fifth || 'info',
                allowHtml: true,
                saveInHistory: true,
                duration: 6000,
            });
        }

        return showNotificationToast({
            title: first,
            message: '',
            variant: second || 'info',
        });
    }

    window.AppToasts = {
        show: showNotificationToast,
        info: (message, title = 'Informacja') => showNotificationToast({ variant: 'info', title, message }),
        success: (message, title = 'Gotowe') => showNotificationToast({ variant: 'success', title, message }),
        error: (message, title = 'Błąd') => showNotificationToast({ variant: 'error', title, message }),
        warning: (message, title = 'Uwaga') => showNotificationToast({ variant: 'warning', title, message }),
        conflict: showConflictToast,
        forbidden: showForbiddenToast,
        save: showSaveNotification,
        handleSaveResponse,
        externalChange: {
            ensure: ensureExternalChangeToast,
            update: updateExternalChangeToast,
            show: showExternalChangeToast,
            hide: hideExternalChangeToast,
        },
        confirm: showConfirmDialog,
        alert: showAlertDialog,
        prompt: showPromptDialog,
    };

    window.AppDialogs = {
        confirm: showConfirmDialog,
        alert: showAlertDialog,
        prompt: showPromptDialog,
    };
    window.showToast = legacyShowToast;
    window.showSaveNotification = showSaveNotification;
    window.handleSaveResponse = handleSaveResponse;
    window.toggleNotificationPanel = toggleNotificationPanel;
    window.clearAllNotifications = clearAllNotifications;
    window.handleHistoryClick = handleHistoryClick;
    installAlertHandler();
    installDialogHandlers();

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
