// Tickets System Widget
if (typeof window.TICKET_SERVER_URL === 'undefined') {
    window.TICKET_SERVER_URL = window.CONFIG.API_URL;
}
var TICKET_SERVER_URL = window.TICKET_SERVER_URL;

// Department colors matching admin panel
if (typeof window.TICKET_DEPT_COLORS === 'undefined') {
    window.TICKET_DEPT_COLORS = {
        Progi: {
            primary: '#2563eb',
            light: '#dbeafe',
            gradient: 'linear-gradient(135deg, #2563eb, #1d4ed8)',
        },
        Inne: {
            primary: '#6b7280',
            light: '#f3f4f6',
            gradient: 'linear-gradient(135deg, #6b7280, #4b5563)',
        },
    };
}
var TICKET_DEPT_COLORS = window.TICKET_DEPT_COLORS;
window.__ticketWidgetInitializing = window.__ticketWidgetInitializing || false;
window.__ticketWidgetInitialized = window.__ticketWidgetInitialized || false;
var ticketWorkflowStatuses = [];

function showTicketToast(variant, message, title) {
    if (window.AppToasts?.show) {
        window.AppToasts.show({
            variant,
            title: title || (variant === 'success' ? 'Gotowe' : 'Błąd'),
            message,
        });
    }
}

function normalizeTicketStatusClass(status) {
    return String(status || '')
        .toLowerCase()
        .replace(/\s/g, '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');
}

async function loadTicketWorkflowStatuses() {
    try {
        const response = await fetch(`${TICKET_SERVER_URL}/api/tickets/statuses`);
        if (response.ok) {
            const statuses = await response.json();
            if (Array.isArray(statuses) && statuses.length) ticketWorkflowStatuses = statuses;
        }
    } catch (error) {
        console.error('Error loading ticket statuses:', error);
    }
}

function getTicketColors() {
    const { dept } = getContext();
    return TICKET_DEPT_COLORS[dept] || TICKET_DEPT_COLORS['Inne'];
}

function initTicketWidget() {
    if (
        window.__ticketWidgetInitializing ||
        window.__ticketWidgetInitialized ||
        document.getElementById('ticket-widget-container')
    ) {
        return;
    }

    window.__ticketWidgetInitializing = true;

    waitForAuthUser()
        .then((user) => {
            if (!user) {
                console.log('Ticket widget disabled: user not logged in');
                window.__ticketWidgetInitializing = false;
                return;
            }
            if (!canReadTickets(user)) {
                console.log('Ticket widget disabled: missing tickets access');
                window.__ticketWidgetInitializing = false;
                return;
            }
            loadTicketWorkflowStatuses().finally(setupWidget);
        })
        .catch((err) => {
            window.__ticketWidgetInitializing = false;
            console.error('Ticket auth check failed:', err);
        });
}

function getCloseTicketStatusCode() {
    const terminalStatuses = ticketWorkflowStatuses.filter((status) => status.isTerminal);
    return terminalStatuses.at(-1)?.code || null;
}

function waitForAuthUser() {
    if (window.currentUser) return Promise.resolve(window.currentUser);
    if (window.auth) return Promise.resolve(window.auth.user || null);

    return new Promise((resolve) => {
        window.addEventListener(
            'auth-ready',
            (event) => {
                resolve(event.detail?.user || null);
            },
            { once: true },
        );
    });
}

function hasAccessLevel(accessLevel, requiredLevel = 'read') {
    const ACCESS_LEVELS = ['read', 'write', 'manage'];
    return ACCESS_LEVELS.indexOf(accessLevel) >= ACCESS_LEVELS.indexOf(requiredLevel);
}

function canReadTickets(user = window.currentUser) {
    if (window.auth?.isAll || window.auth?.hasModuleAccess?.('tickets', 'read')) {
        return true;
    }

    if (user?.department === 'all') return true;

    return (user?.access?.modules || []).some(
        (access) => access.moduleSlug === 'tickets' && hasAccessLevel(access.accessLevel, 'read'),
    );
}

function canManageTickets(user = window.currentUser) {
    if (window.auth?.isAll || window.auth?.hasModuleAccess?.('tickets', 'manage')) {
        return true;
    }

    return (user?.access?.modules || []).some(
        (access) => access.moduleSlug === 'tickets' && hasAccessLevel(access.accessLevel, 'manage'),
    );
}

function setupWidget() {
    if (document.getElementById('ticket-widget-container')) {
        window.__ticketWidgetInitializing = false;
        window.__ticketWidgetInitialized = true;
        return;
    }

    const colors = getTicketColors();

    let ticketSocket = null;

    function connectTicketSocket() {
        if (ticketSocket || !window.appSocketClient?.getSocket) return;

        window.appSocketClient.getSocket().then((sharedSocket) => {
            ticketSocket = sharedSocket;

            const subscribeTicketsWidget = () => {
                window.appSocketClient.subscribePresence({
                    action: 'enter',
                    page: 'tickets-widget',
                    tab: 'all',
                });
            };

            if (ticketSocket.connected) {
                subscribeTicketsWidget();
            }

            ticketSocket.on('connect', () => {
                console.log('[TICKETS] Socket.IO connected');
                subscribeTicketsWidget();
            });

            ticketSocket.on('tickets_update', (data) => {
                console.log('[TICKETS] Tickets update received via Socket.IO');
                fetchTickets();
                if (currentTicketId) openTicketChat(currentTicketId);
            });
            // Also listen for task comment updates - when comment is added in projekty.html
            ticketSocket.on('projects_task_comment', (data) => {
                console.log('[TICKETS] Task comment update received:', data);
                fetchTickets();
                if (currentTicketId) openTicketChat(currentTicketId);
            });
            // Also listen for task status updates - when task is marked as done in projekty.html
            ticketSocket.on('projects_task_updated', (data) => {
                console.log('[TICKETS] Task updated received:', data);
                fetchTickets();
                if (currentTicketId) openTicketChat(currentTicketId);
            });
        });
    }

    function initializeTicketSocket() {
        if (window.appSocketClient?.getSocket) return connectTicketSocket();

        const existingScript = document.querySelector('script[src="/components/shared/socket-client.js"]');
        if (existingScript) {
            existingScript.addEventListener('load', connectTicketSocket, { once: true });
            return;
        }

        const script = document.createElement('script');
        script.src = '/components/shared/socket-client.js';
        script.onload = connectTicketSocket;
        script.onerror = () => console.error('[TICKETS] Failed to load shared socket client');
        document.head.appendChild(script);
    }

    initializeTicketSocket();

    function ensureOverlayDock() {
        let dock = document.getElementById('app-overlay-dock');
        if (dock) return dock;

        dock = document.createElement('div');
        dock.id = 'app-overlay-dock';
        document.body.appendChild(dock);
        return dock;
    }

    // Inject CSS with enhanced styles
    const style = document.createElement('style');
    style.id = 'ticket-widget-styles';
    style.textContent = `
        @keyframes ticketSlideUp {
            from { opacity: 0; transform: translateY(15px); }
            to { opacity: 1; transform: translateY(0); }
        }
        
        @keyframes ticketPulse {
            0%, 100% { transform: scale(1); }
            50% { transform: scale(1.05); }
        }
        
        @keyframes ticketFadeIn {
            from { opacity: 0; }
            to { opacity: 1; }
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

        #ticket-widget-container {
            position: relative;
            z-index: 1;
            font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
        }

        #ticket-fab {
            background: linear-gradient(135deg, #f59e0b, #d97706);
            color: white;
            width: 52px;
            height: 52px;
            border-radius: 16px;
            display: flex;
            align-items: center;
            justify-content: center;
            font-size: 24px;
            box-shadow: 0 10px 24px rgba(245, 158, 11, 0.34);
            cursor: pointer;
            transition: transform 0.18s ease, box-shadow 0.18s ease;
            position: relative;
        }

        #ticket-fab:hover {
            transform: translateY(-2px);
            box-shadow: 0 14px 28px rgba(245, 158, 11, 0.42);
        }
        
        #ticket-fab svg {
            width: 24px;
            height: 24px;
        }
        
        #ticket-menu {
            position: absolute;
            bottom: 68px;
            left: -70px;
            background: rgba(255, 255, 255, 0.97);
            border: 1px solid rgba(226, 232, 240, 0.95);
            border-radius: 18px;
            box-shadow: 0 24px 56px rgba(15, 23, 42, 0.2);
            width: min(370px, calc(100vw - 40px));
            display: none;
            overflow: hidden;
            animation: ticketSlideUp 0.25s ease-out;
            backdrop-filter: blur(18px);
            -webkit-backdrop-filter: blur(18px);
        }

        #ticket-widget-container.is-open #ticket-menu {
            display: block;
        }

        .ticket-menu-header {
            padding: 16px 20px;
            background: linear-gradient(180deg, #ffffff, #f8fafc);
            color: #0f172a;
            border-bottom: 1px solid #e2e8f0;
            font-weight: 700;
            font-size: 1rem;
            display: flex;
            justify-content: space-between;
            align-items: center;
        }
        
        .ticket-menu-header svg {
            opacity: 0.8;
        }

        .ticket-btn-add {
            background: linear-gradient(135deg, #10b981, #059669);
            color: white;
            border: none;
            padding: 12px 16px;
            border-radius: 10px;
            cursor: pointer;
            font-size: 0.9rem;
            font-weight: 600;
            width: 100%;
            display: flex;
            align-items: center;
            justify-content: center;
            gap: 8px;
            transition: all 0.2s;
            box-shadow: 0 4px 12px rgba(16, 185, 129, 0.3);
        }
        
        .ticket-btn-add:hover {
            transform: translateY(-2px);
            box-shadow: 0 6px 16px rgba(16, 185, 129, 0.4);
        }

        #ticket-list-preview {
            max-height: 320px;
            overflow-y: auto;
            padding: 8px;
        }
        
        #ticket-list-preview::-webkit-scrollbar {
            width: 6px;
        }
        
        #ticket-list-preview::-webkit-scrollbar-track {
            background: #f3f4f6;
        }
        
        #ticket-list-preview::-webkit-scrollbar-thumb {
            background: #d1d5db;
            border-radius: 3px;
        }

        .ticket-preview-card {
            padding: 14px 16px;
            margin-bottom: 8px;
            background: white;
            border: 1px solid #e5e7eb;
            border-radius: 12px;
            cursor: pointer;
            transition: all 0.2s;
        }

        .ticket-preview-card:hover {
            border-color: #2563eb;
            background: #f8fafc;
            transform: translateX(4px);
        }
        
        .ticket-preview-card:last-child {
            margin-bottom: 0;
        }

        .ticket-preview-status {
            font-size: 10px;
            padding: 4px 8px;
            border-radius: 12px;
            text-transform: uppercase;
            font-weight: 700;
            letter-spacing: 0.5px;
        }

        .status-nowe { background: #dbeafe; color: #1e40af; }
        .status-wtrakcie { background: #fef3c7; color: #92400e; }
        .status-rozwiązane, .status-rozwiazane { background: #d1fae5; color: #065f46; }

        /* Modal Styles */
        .ticket-modal {
            display: none;
            position: fixed;
            top: 0;
            left: 0;
            width: 100%;
            height: 100%;
            background: rgba(0,0,0,0.6);
            z-index: 100010;
            justify-content: center;
            align-items: center;
            backdrop-filter: blur(8px);
            animation: ticketFadeIn 0.2s ease;
        }

        .ticket-modal-content {
            background: white;
            width: 95%;
            max-width: 600px;
            border-radius: 20px;
            box-shadow: 0 25px 50px rgba(0,0,0,0.25);
            display: flex;
            flex-direction: column;
            max-height: 85vh;
            overflow: hidden;
            animation: ticketSlideUp 0.3s ease;
        }

        .ticket-modal-header {
            padding: 20px 24px;
            background: linear-gradient(135deg, #1f2937, #374151);
            color: white;
            display: flex;
            justify-content: space-between;
            align-items: center;
        }
        
        .ticket-modal-header h3 {
            margin: 0;
            font-size: 1.25rem;
            font-weight: 700;
        }
        
        .ticket-chat-area {
            flex: 1;
            padding: 20px 24px;
            overflow-y: auto;
            background: linear-gradient(to bottom, #f9fafb, #ffffff);
            display: flex;
            flex-direction: column;
            gap: 12px;
            min-height: 300px;
        }

        .ticket-message {
            max-width: 80%;
            padding: 12px 16px;
            border-radius: 16px;
            font-size: 0.9rem;
            position: relative;
            box-shadow: 0 2px 8px rgba(0,0,0,0.06);
            line-height: 1.5;
        }

        .ticket-message.user {
            align-self: flex-end;
            background: linear-gradient(135deg, #2563eb, #1d4ed8);
            color: white;
            border-bottom-right-radius: 4px;
        }

        .ticket-message.admin {
            align-self: flex-start;
            background: white;
            border: 2px solid #e5e7eb;
            color: #374151;
            border-bottom-left-radius: 4px;
        }
        
        .ticket-message .msg-meta {
            font-size: 0.7rem;
            opacity: 0.75;
            margin-bottom: 6px;
            font-weight: 600;
        }
        
        .ticket-message.admin .admin-badge {
            background: linear-gradient(135deg, #ef4444, #dc2626);
            color: white;
            padding: 2px 6px;
            border-radius: 8px;
            font-size: 0.65rem;
            margin-right: 6px;
        }

        .ticket-input-area {
            padding: 16px 24px;
            background: white;
            border-top: 2px solid #f3f4f6;
            display: flex;
            gap: 10px;
            align-items: center;
        }

        .ticket-input {
            flex: 1;
            padding: 14px 16px;
            border: 2px solid #e5e7eb;
            border-radius: 12px;
            outline: none;
            font-size: 0.95rem;
            transition: all 0.2s;
        }
        
        .ticket-input:focus {
            border-color: #2563eb;
            box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.1);
        }
        
        .ticket-send-btn {
            background: linear-gradient(135deg, #2563eb, #1d4ed8);
            color: white;
            border: none;
            padding: 12px 20px;
            border-radius: 12px;
            cursor: pointer;
            font-weight: 600;
            font-size: 0.9rem;
            transition: all 0.2s;
            display: flex;
            align-items: center;
            gap: 6px;
            box-shadow: 0 4px 12px rgba(37, 99, 235, 0.3);
        }
        
        .ticket-send-btn:hover {
            transform: translateY(-2px);
            box-shadow: 0 6px 16px rgba(37, 99, 235, 0.4);
        }
        
        .ticket-send-btn.success {
            background: linear-gradient(135deg, #10b981, #059669);
            box-shadow: 0 4px 12px rgba(16, 185, 129, 0.3);
        }
        
        .ticket-send-btn.success:hover {
            box-shadow: 0 6px 16px rgba(16, 185, 129, 0.4);
        }
        
        .ticket-send-btn.secondary {
            background: #6b7280;
            box-shadow: none;
        }

        .ticket-notification-badge {
            position: absolute;
            top: -6px;
            right: -6px;
            background: linear-gradient(135deg, #ef4444, #dc2626);
            color: white;
            border-radius: 10px;
            min-width: 22px;
            height: 22px;
            padding: 0 6px;
            font-size: 11px;
            display: flex;
            align-items: center;
            justify-content: center;
            font-weight: 700;
            box-shadow: 0 2px 8px rgba(239, 68, 68, 0.4);
            z-index: 10001;
            animation: ticketPulse 2s infinite;
        }

        .ticket-preview-badge {
            background: linear-gradient(135deg, #ef4444, #dc2626);
            color: white;
            font-size: 9px;
            padding: 3px 8px;
            border-radius: 10px;
            font-weight: 700;
            white-space: nowrap;
        }
        
        .ticket-empty-state {
            text-align: center;
            padding: 30px 20px;
            color: #9ca3af;
        }
        
        .ticket-empty-state svg {
            opacity: 0.3;
            margin-bottom: 12px;
        }

        @media (max-width: 640px) {
            #app-overlay-dock {
                left: 10px;
                bottom: 10px;
                padding: 6px;
                gap: 8px;
                border-radius: 18px;
            }

            #ticket-fab {
                width: 48px;
                height: 48px;
                border-radius: 14px;
            }

            #ticket-menu {
                left: -64px;
                bottom: 62px;
                width: calc(100vw - 20px);
            }
        }
    `;
    document.head.appendChild(style);

    // Inject HTML with enhanced design
    const container = document.createElement('div');
    container.id = 'ticket-widget-container';
    container.innerHTML = `
        <div id="ticket-fab">
            <svg viewBox="0 0 24 24" fill="currentColor">
                <path d="M20 2H4c-1.1 0-2 .9-2 2v18l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zm0 14H6l-2 2V4h16v12z"/>
                <path d="M7 9h10v2H7zm0-3h10v2H7zm0 6h7v2H7z"/>
            </svg>
        </div>
        <div id="ticket-menu">
            <div class="ticket-menu-header">
                <span style="display: flex; align-items: center; gap: 8px;">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
                        <path d="M19 3H4.99c-1.11 0-1.98.9-1.98 2L3 19c0 1.1.88 2 1.99 2H19c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm0 12h-4c0 1.66-1.35 3-3 3s-3-1.34-3-3H4.99V5H19v10z"/>
                    </svg>
                    Twoje zgłoszenia
                </span>
            </div>
            <div id="ticket-list-preview">
                <div class="ticket-empty-state">
                    <svg width="40" height="40" viewBox="0 0 24 24" fill="currentColor">
                        <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z"/>
                    </svg>
                    <div style="font-weight: 600;">Brak zgłoszeń</div>
                    <div style="font-size: 0.85rem; margin-top: 4px;">Utwórz nowe zgłoszenie poniżej</div>
                </div>
            </div>
            <div style="padding: 12px 14px; background: #f9fafb; border-top: 1px solid #e5e7eb;">
                <button class="ticket-btn-add" onclick="openCreateTicketModal()">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                        <path d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z"/>
                    </svg>
                    Nowe zgłoszenie
                </button>
            </div>
        </div>
    `;
    ensureOverlayDock().appendChild(container);
    window.__ticketWidgetInitializing = false;
    window.__ticketWidgetInitialized = true;

    const ticketFab = container.querySelector('#ticket-fab');
    ticketFab.addEventListener('click', (event) => {
        event.stopPropagation();
        container.classList.toggle('is-open');
    });

    document.addEventListener('click', (event) => {
        if (
            !container.contains(event.target) &&
            !event.target.closest('.ticket-modal')
        ) {
            container.classList.remove('is-open');
        }
    });

    // Create Ticket Modal (Enhanced)
    const createModal = document.createElement('div');
    createModal.id = 'createTicketModal';
    createModal.className = 'ticket-modal';
    createModal.innerHTML = `
        <div class="ticket-modal-content" style="max-width: 500px;">
            <div class="ticket-modal-header">
                <h3 style="display: flex; align-items: center; gap: 10px;">
                    <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor">
                        <path d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z"/>
                    </svg>
                    Nowe zgłoszenie
                </h3>
                <button onclick="document.getElementById('createTicketModal').style.display='none'" 
                    style="border:none; background:rgba(255,255,255,0.2); color:white; width:36px; height:36px; border-radius:50%; cursor:pointer; font-size:1.25rem; display:flex; align-items:center; justify-content:center;">&times;</button>
            </div>
            <div style="padding: 24px;">
                <label style="display:block; margin-bottom:8px; font-weight:600; color:#374151; font-size:0.9rem;">
                    📝 Temat zgłoszenia
                </label>
                <input type="text" id="newTicketTitle" placeholder="Krótki opis problemu..." style="
                    width:100%; padding:14px 16px; border:2px solid #e5e7eb; border-radius:12px; margin-bottom:20px; font-size:1rem;
                    transition: all 0.2s; outline: none;
                " onfocus="this.style.borderColor='#2563eb'" onblur="this.style.borderColor='#e5e7eb'">
                
                <label style="display:block; margin-bottom:8px; font-weight:600; color:#374151; font-size:0.9rem;">
                    💬 Opis problemu
                </label>
                <textarea id="newTicketDesc" placeholder="Opisz szczegółowo swój problem lub pytanie..." style="
                    width:100%; height:120px; padding:14px 16px; border:2px solid #e5e7eb; border-radius:12px; resize:vertical; font-size:0.95rem;
                    transition: all 0.2s; outline: none; font-family: inherit;
                " onfocus="this.style.borderColor='#2563eb'" onblur="this.style.borderColor='#e5e7eb'"></textarea>
                
                <div style="margin-top:24px; display:flex; gap:12px; justify-content:flex-end;">
                    <button onclick="document.getElementById('createTicketModal').style.display='none'" 
                        class="ticket-send-btn secondary" style="padding:12px 20px;">Anuluj</button>
                    <button onclick="submitNewTicket()" class="ticket-send-btn success" style="padding:12px 24px;">
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                            <path d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z"/>
                        </svg>
                        Wyślij zgłoszenie
                    </button>
                </div>
            </div>
        </div>
    `;
    document.body.appendChild(createModal);

    // Chat Modal (Enhanced)
    const chatModal = document.createElement('div');
    chatModal.id = 'ticketChatModal';
    chatModal.className = 'ticket-modal';
    chatModal.innerHTML = `
        <div class="ticket-modal-content" style="height: 600px; max-height: 85vh;">
            <div class="ticket-modal-header" id="ticketChatHeader">
                <div>
                    <h3 id="chatTicketTitle" style="margin-bottom: 6px;">Zgłoszenie</h3>
                    <div style="display: flex; align-items: center; gap: 8px;">
                        <span id="chatTicketStatus" class="ticket-preview-status"></span>
                        <span style="opacity: 0.7; font-size: 0.8rem;" id="chatTicketMeta"></span>
                    </div>
                </div>
                <button onclick="closeTicketChat()" style="border:none; background:rgba(255,255,255,0.2); color:white; width:40px; height:40px; border-radius:50%; cursor:pointer; font-size:1.5rem; display:flex; align-items:center; justify-content:center; transition: all 0.2s;"
                    onmouseover="this.style.background='rgba(255,255,255,0.3)'" onmouseout="this.style.background='rgba(255,255,255,0.2)'">&times;</button>
            </div>
            <div id="ticketChatArea" class="ticket-chat-area"></div>
            <div class="ticket-input-area">
                <input type="text" id="ticketChatInput" class="ticket-input" placeholder="Napisz wiadomość..." onkeypress="if(event.key==='Enter') sendTicketMessage()">
                <button onclick="sendTicketMessage()" class="ticket-send-btn">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                        <path d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z"/>
                    </svg>
                </button>
                <button id="ticketCloseTopicBtn" onclick="closeTicketTopic()" class="ticket-send-btn success" title="Zamknij zgłoszenie">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                        <path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z"/>
                    </svg>
                </button>
            </div>
        </div>
    `;
    document.body.appendChild(chatModal);
    const closeTopicButton = document.getElementById('ticketCloseTopicBtn');
    if (closeTopicButton && !canManageTickets()) {
        closeTopicButton.style.display = 'none';
    }

    // Initial Load
    fetchTickets();
}

function updateTicketNotifications(tickets) {
    const { dept } = getContext();
    console.log('Updating notifications. Dept:', dept, 'Total tickets:', tickets.length);

    if (!dept) return;

    // Show notifications for ALL tickets (remove dept filter for debugging)
    // let myTickets = tickets;
    // if (dept && dept !== 'Inne') {
    //     myTickets = tickets.filter(t => t.department.toLowerCase() === dept.toLowerCase());
    // }

    let myTickets = tickets;

    let totalUnread = 0;
    const notificationState = JSON.parse(
        localStorage.getItem('ticket_notifications_state') || '{}',
    );
    let stateChanged = false;

    myTickets.forEach((ticket) => {
        if (!notificationState[ticket.id]) {
            // New ticket seen for first time, assume read? Or unread?
            // If I created it, it's read. If someone else (admin) created it?
            // Safer to assume "unread" if it's new to me, but that might be annoying on first load.
            // Let's assume on first load everything existing is "read" to avoid spam,
            // UNLESS we want to highlight new replies.
            // Better: Init with current state so 0 notifications start, then track changes.
            // But if I refresh page, I lose 'memory' if I don't persist.
            // If I assume everything read on init, I miss real updates while I was gone.

            // For now: Init as "read all" if missing, to prevent massive badge on first run.
            const lastMsgTime =
                ticket.messages.length > 0
                    ? new Date(ticket.messages[ticket.messages.length - 1].timestamp).getTime()
                    : 0;
            notificationState[ticket.id] = {
                lastReadMsg: lastMsgTime,
                lastStatus: ticket.status,
            };
            stateChanged = true;
        }

        const stored = notificationState[ticket.id];
        let unreadCount = 0;

        // Count messages newer than lastReadMsg
        const unreadMsgs = ticket.messages.filter(
            (m) => new Date(m.timestamp).getTime() > stored.lastReadMsg,
        );
        unreadCount += unreadMsgs.length;

        // Check status change
        if (ticket.status !== stored.lastStatus) {
            unreadCount++;
        }

        ticket.unreadCount = unreadCount;
        totalUnread += unreadCount;
    });

    if (stateChanged) {
        localStorage.setItem('ticket_notifications_state', JSON.stringify(notificationState));
    }

    // Update FAB Badge
    const fab = document.getElementById('ticket-fab');
    if (!fab) return;

    let badge = fab.querySelector('.ticket-notification-badge');
    console.log('Total unread:', totalUnread);

    if (totalUnread > 0) {
        if (!badge) {
            badge = document.createElement('div');
            badge.className = 'ticket-notification-badge';
            fab.appendChild(badge);
        }
        badge.textContent = totalUnread > 99 ? '99+' : totalUnread;
    } else {
        if (badge) badge.remove();
    }
}

async function fetchTickets() {
    if (!canReadTickets()) return;

    try {
        const response = await fetch(`${TICKET_SERVER_URL}/api/tickets`);
        if (response.status === 401) {
            console.warn('Unauthorized ticket fetch');
            return;
        }
        const tickets = await response.json();
        console.log('[TICKETS] Fetched tickets:', tickets.length);

        // Show all user tickets (for debugging - remove dept filter for now)
        // const { dept } = getContext();
        // const filtered = tickets.filter(t => t.department && t.department.toLowerCase() === dept.toLowerCase());

        // Update notifications (uses filtered logic internally)
        updateTicketNotifications(tickets);

        // Show ALL tickets for now (remove department filter for debugging)
        renderTicketPreview(tickets);
    } catch (e) {
        console.error('Error fetching tickets:', e);
    }
}

function renderTicketPreview(tickets) {
    const list = document.getElementById('ticket-list-preview');
    if (!list) return;

    if (tickets.length === 0) {
        list.innerHTML = `
            <div class="ticket-empty-state">
                <svg width="40" height="40" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z"/>
                </svg>
                <div style="font-weight: 600;">Brak zgłoszeń</div>
                <div style="font-size: 0.85rem; margin-top: 4px;">Utwórz nowe zgłoszenie poniżej</div>
            </div>
        `;
        return;
    }

    list.innerHTML = tickets
        .map((ticket) => {
            const statusClass = normalizeTicketStatusClass(ticket.status);
            const hasUnread = ticket.unreadCount > 0;

            return `
            <div class="ticket-preview-card" onclick="openTicketChat('${ticket.id}')" style="${hasUnread ? 'border-color: #ef4444; background: #fef2f2;' : ''}">
                <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 8px;">
                    <div style="flex: 1; min-width: 0;">
                        <div style="font-weight: 600; font-size: 0.95rem; color: #1f2937; margin-bottom: 4px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
                            ${escapeHtml(ticket.title)}
                        </div>
                        <div style="font-size: 0.8rem; color: #6b7280; display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
                            <span class="ticket-preview-status status-${statusClass}">${ticket.status}</span>
                            <span>•</span>
                            <span>${new Date(ticket.createdAt).toLocaleDateString('pl-PL')}</span>
                            ${ticket.createdBy ? `<span>• przez ${escapeHtml(ticket.createdBy)}</span>` : ''}
                        </div>
                    </div>
                    <div style="display: flex; flex-direction: column; align-items: flex-end; gap: 4px;">
                        ${hasUnread ? `<span class="ticket-preview-badge">${ticket.unreadCount} nowe</span>` : ''}
                        <span style="font-size: 0.75rem; color: #9ca3af; display: flex; align-items: center; gap: 4px;">
                            <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
                                <path d="M20 2H4c-1.1 0-1.99.9-1.99 2L2 22l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zm-2 12H6v-2h12v2zm0-3H6V9h12v2zm0-3H6V6h12v2z"/>
                            </svg>
                            ${ticket.messages.length}
                        </span>
                    </div>
                </div>
            </div>
        `;
        })
        .join('');
}

if (typeof window.currentTicketId === 'undefined') {
    window.currentTicketId = null;
}
var currentTicketId = window.currentTicketId;

function getContext() {
    const user = window.currentUser || {};
    const nick = user.username || 'Użytkownik';

    const deptInput = document.getElementById('user-dept');
    let dept = user.department || (deptInput ? deptInput.value : null);

    if (!dept || dept === 'all' || dept === 'Inne') {
        const title = document.title;
        dept = title.includes('Progi') ? 'Progi' : 'Inne';
    }

    // Normalize known departments to capitalized version
    if (dept && typeof dept === 'string') {
        const lowerDept = dept.toLowerCase();
        if (lowerDept.includes('progi')) dept = 'Progi';
    }

    console.log('Ticket Context:', { dept, nick, userDept: user.department });
    return { dept, nick };
}

// (Duplicate functions removed - using the versions with notification logic above)

function openCreateTicketModal() {
    document.getElementById('ticket-widget-container')?.classList.remove('is-open');
    document.getElementById('createTicketModal').style.display = 'flex';
    document.getElementById('newTicketTitle').value = '';
    document.getElementById('newTicketDesc').value = '';
    document.getElementById('newTicketTitle').focus();
}

async function submitNewTicket() {
    const title = document.getElementById('newTicketTitle').value.trim();
    const desc = document.getElementById('newTicketDesc').value.trim();
    const { dept, nick } = getContext();

    if (!title || !desc) {
        alert('Wypełnij tytuł i opis');
        return;
    }

    try {
        const res = await fetch(`${TICKET_SERVER_URL}/api/tickets`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                title,
                description: desc,
                department: dept,
            }),
        });

        if (res.ok) {
            document.getElementById('createTicketModal').style.display = 'none';
            fetchTickets();
            const data = await res.json();
            openTicketChat(data.ticket.id);
        } else {
            alert('Błąd podczas tworzenia zgłoszenia');
        }
    } catch (e) {
        console.error(e);
        alert('Błąd połączenia');
    }
}

async function openTicketChat(ticketId) {
    document.getElementById('ticket-widget-container')?.classList.remove('is-open');
    currentTicketId = ticketId;
    const modal = document.getElementById('ticketChatModal');
    modal.style.display = 'flex';

    // Load fresh data
    try {
        const response = await fetch(`${TICKET_SERVER_URL}/api/tickets`);
        const tickets = await response.json();
        const ticket = tickets.find((t) => t.id === ticketId);

        if (ticket) {
            // Mark as read in Notification State
            const notificationState = JSON.parse(
                localStorage.getItem('ticket_notifications_state') || '{}',
            );
            const latestMsgTime =
                ticket.messages.length > 0
                    ? new Date(ticket.messages[ticket.messages.length - 1].timestamp).getTime()
                    : 0;

            notificationState[ticket.id] = {
                lastReadMsg: latestMsgTime,
                lastStatus: ticket.status,
            };
            localStorage.setItem('ticket_notifications_state', JSON.stringify(notificationState));

            // Refresh UI Badges
            updateTicketNotifications(tickets); // This re-calculates, so it should be 0 now if we updated localStorage correctly

            // Refresh Preview List
            const { dept } = getContext();
            let displayTickets = tickets;
            if (dept && dept !== 'Inne') {
                displayTickets = tickets.filter(
                    (t) => t.department && t.department.toLowerCase() === dept.toLowerCase(),
                );
            }
            renderTicketPreview(displayTickets);

            document.getElementById('chatTicketTitle').textContent = ticket.title;
            const statusEl = document.getElementById('chatTicketStatus');
            statusEl.className = `ticket-preview-status status-${normalizeTicketStatusClass(ticket.status)}`;
            statusEl.textContent = ticket.status;
            if (canManageTickets()) {
                statusEl.style.cursor = 'pointer';
                statusEl.title = 'Kliknij aby zmienić status';
                statusEl.onclick = (e) => {
                    e.stopPropagation();
                    if (typeof cycleTicketStatus === 'function') {
                        cycleTicketStatus(ticketId, ticket.status);
                    }
                };
            } else {
                statusEl.style.cursor = 'default';
                statusEl.title = '';
                statusEl.onclick = null;
            }

            renderChatMessages(ticket.messages);
            scrollToBottom();
        }
    } catch (e) {
        console.error(e);
    }
}

function closeTicketChat() {
    currentTicketId = null;
    document.getElementById('ticketChatModal').style.display = 'none';
}

async function closeTicketTopic() {
    if (!currentTicketId) return;
    const closeStatus = getCloseTicketStatusCode();
    if (!closeStatus) {
        alert('Nie udało się załadować statusu zamknięcia zgłoszenia');
        return;
    }

    if (await confirm('Czy na pewno chcesz zamknąć i usunąć to zgłoszenie?')) {
        try {
            const response = await fetch(`${TICKET_SERVER_URL}/api/tickets/${currentTicketId}/status`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ status: closeStatus }),
            });
            if (!response.ok) throw new Error('Failed to close ticket');
            // Remove from notification state
            const notificationState = JSON.parse(
                localStorage.getItem('ticket_notifications_state') || '{}',
            );
            delete notificationState[currentTicketId];
            localStorage.setItem('ticket_notifications_state', JSON.stringify(notificationState));

            closeTicketChat();
            fetchTickets(); // Refresh list
            showTicketToast('success', 'Zgłoszenie zostało zamknięte.', 'Zamknięto zgłoszenie');
        } catch (e) {
            console.error('Error closing ticket:', e);
            showTicketToast('error', 'Nie udało się zamknąć zgłoszenia.');
        }
    }
}

function renderChatMessages(messages) {
    const area = document.getElementById('ticketChatArea');

    if (messages.length === 0) {
        area.innerHTML = `
            <div style="text-align: center; padding: 40px 20px; color: #9ca3af;">
                <svg width="48" height="48" viewBox="0 0 24 24" fill="currentColor" style="opacity: 0.3; margin-bottom: 12px;">
                    <path d="M20 2H4c-1.1 0-2 .9-2 2v18l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2z"/>
                </svg>
                <div style="font-weight: 600; font-size: 1rem;">Brak wiadomości</div>
                <div style="font-size: 0.875rem; margin-top: 4px;">Napisz pierwszą wiadomość poniżej</div>
            </div>
        `;
        return;
    }

    area.innerHTML = messages
        .map(
            (m) => `
        <div class="ticket-message ${m.isAdmin ? 'admin' : 'user'}">
            <div class="msg-meta">
                ${m.isAdmin ? '<span class="admin-badge">ADMIN</span>' : ''}
                ${escapeHtml(m.sender)} • ${new Date(m.timestamp).toLocaleString('pl-PL', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
            </div>
            <div style="line-height: 1.5;">${escapeHtml(m.text)}</div>
        </div>
    `,
        )
        .join('');
}

async function sendTicketMessage() {
    const input = document.getElementById('ticketChatInput');
    const text = input.value.trim();
    if (!text || !currentTicketId) return;

    const { nick } = getContext();

    try {
        await fetch(`${TICKET_SERVER_URL}/api/tickets/${currentTicketId}/messages`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                text,
                isAdmin: canManageTickets(),
            }),
        });
        input.value = '';
        openTicketChat(currentTicketId); // Reload to show message
    } catch (e) {
        console.error(e);
    }
}

async function cycleTicketStatus(id, currentStatus) {
    const statuses = ticketWorkflowStatuses.map((status) => status.code);
    if (!statuses.length) return;
    const nextIndex = (statuses.indexOf(currentStatus) + 1) % statuses.length;
    const nextStatus = statuses[nextIndex] || statuses[0];

    if (await confirm(`Czy zmienić status na: ${nextStatus}?`)) {
        try {
            await fetch(`${TICKET_SERVER_URL}/api/tickets/${id}/status`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ status: nextStatus }),
            });
            openTicketChat(id); // Reload
            fetchTickets(); // Reload preview
        } catch (e) {
            console.error(e);
        }
    }
}

function scrollToBottom() {
    const area = document.getElementById('ticketChatArea');
    area.scrollTop = area.scrollHeight;
}

function escapeHtml(text) {
    return String(text ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}


// Make functions global
window.openCreateTicketModal = openCreateTicketModal;
window.submitNewTicket = submitNewTicket;
window.openTicketChat = openTicketChat;
window.sendTicketMessage = sendTicketMessage;
window.initTicketWidget = initTicketWidget;
window.closeTicketChat = closeTicketChat;
window.closeTicketTopic = closeTicketTopic;
window.refreshTicketsWidget = function () {
    fetchTickets();
};

// Auto-init
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initTicketWidget);
} else {
    initTicketWidget();
}
