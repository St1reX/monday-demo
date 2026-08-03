/**
 * Order Chat Integration Script
 * Wspólny skrypt do integracji czatu zamówień w różnych działach
 * Autor: System Zarządzania Produkcją
 * Wersja: 1.0
 */

(function() {
    'use strict';

    // Konfiguracja
    const CONFIG = {
        department: null, // 'progi', 'magazyn'
        ordersListEndpoint: null,
        refreshInterval: 30000, // 30 sekund
        chatPath: '../magazyn/order-chat.html'
    };

    // Stan
    let socket = null;
    let currentUser = null;
    let orderUnreadCounts = {};
    let ordersList = [];
    let isInitialized = false;

    /**
     * Inicjalizuje integrację czatu
     * @param {string} department - nazwa działu ('progi', 'magazyn')
     */
    function init(department) {
        if (isInitialized) return;
        
        const resolvedDepartment = window.AppDepartments?.resolve?.(department)?.slug || department;
        CONFIG.department = resolvedDepartment;
        CONFIG.ordersListEndpoint = `/orders_list?department=${encodeURIComponent(resolvedDepartment)}`;

        console.log(`[OrderChatIntegration] Inicjalizacja dla działu: ${resolvedDepartment}`);

        // Poczekaj na załadowanie strony
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', startIntegration);
        } else {
            startIntegration();
        }

        isInitialized = true;
    }

    /**
     * Rozpoczyna integrację - pobiera użytkownika i łączy z socketem
     */
    async function startIntegration() {
        try {
            await fetchUserInfo();
            await loadOrdersList();
            connectSocket();
            addChatButtonsToOrders();
            
            // Odświeżaj co 30 sekund
            setInterval(refreshData, CONFIG.refreshInterval);
        } catch (error) {
            console.error('[OrderChatIntegration] Błąd inicjalizacji:', error);
        }
    }

    /**
     * Pobiera informacje o zalogowanym użytkowniku
     */
    async function fetchUserInfo() {
        try {
            const response = await fetch('/api/auth/me');
            if (response.ok) {
                const data = await response.json();
                currentUser = data.user;
                console.log('[OrderChatIntegration] Użytkownik:', currentUser?.username);
            }
        } catch (e) {
            console.warn('[OrderChatIntegration] Nie udało się pobrać użytkownika:', e);
            currentUser = { username: 'Anonim' };
        }
    }

    /**
     * Ładuje listę zamówień dla działu
     */
    async function loadOrdersList() {
        if (!CONFIG.ordersListEndpoint) return;

        try {
            const response = await fetch(CONFIG.ordersListEndpoint);
            if (response.ok) {
                ordersList = await response.json();
                console.log(`[OrderChatIntegration] Załadowano ${ordersList.length} zamówień`);
                unreadCountsRetryCount = 0;
                requestUnreadCounts();
            }
        } catch (e) {
            console.error('[OrderChatIntegration] Błąd ładowania zamówień:', e);
        }
    }

    let unreadCountsRetryCount = 0;
    const MAX_UNREAD_COUNTS_RETRIES = 5;

    /**
     * Łączy z socket.io i nasłuchuje zdarzeń
     */
    function connectSocket() {
        if (!window.appSocketClient?.getSocket) {
            console.warn('[OrderChatIntegration] Shared socket client nie jest zaladowany');
            return;
        }

        window.appSocketClient.getSocket().then((sharedSocket) => {
            socket = sharedSocket;

            const subscribeOrderChatIntegration = () => {
                window.appSocketClient.subscribePresence({
                    action: 'enter',
                    page: 'order-chat-integration',
                    tab: 'all',
                });
            };

            if (socket.connected) {
                subscribeOrderChatIntegration();
                unreadCountsRetryCount = 0;
                requestUnreadCounts();
            }

            socket.on('connect', () => {
                console.log('[OrderChatIntegration] Polaczono z socket.io');
                subscribeOrderChatIntegration();
                unreadCountsRetryCount = 0;
                requestUnreadCounts();
            });

            socket.on('order_chat:unread_counts', (data) => {
                orderUnreadCounts = data.counts || {};
                unreadCountsRetryCount = 0;
                updateAllChatBadges();
                addChatButtonsToOrders();
            });

            socket.on('order_chat:message:new', (data) => {
                if (data.orderId) {
                    if (data.message?.userId !== currentUser?.username) {
                        orderUnreadCounts[data.orderId] = (orderUnreadCounts[data.orderId] || 0) + 1;
                    }
                    updateChatBadge(data.orderId);
                }
            });

            socket.on('order_chat:message:read', (data) => {
                if (data.orderId && data.userId !== currentUser?.username) {
                    requestUnreadCounts();
                }
            });

            socket.on('order_chat:message:read_by_other', (data) => {
                if (data.orderId) {
                    orderUnreadCounts[data.orderId] = 0;
                    updateChatBadge(data.orderId);
                }
            });

            socket.on('disconnect', () => {
                console.log('[OrderChatIntegration] Rozlaczono z socket.io');
            });
        });
    }

    /**
     * Żąda liczników nieprzeczytanych wiadomości
     */
    function requestUnreadCounts() {
        if (!socket) {
            console.log('[OrderChatIntegration] Socket nie jest dostępny, pomijam żądanie liczników');
            return;
        }

        if (!ordersList || ordersList.length === 0) {
            console.log('[OrderChatIntegration] Lista zamówień pusta, planuję ponowną próbę...');
            if (unreadCountsRetryCount < MAX_UNREAD_COUNTS_RETRIES) {
                unreadCountsRetryCount++;
                setTimeout(() => {
                    console.log(`[OrderChatIntegration] Ponowna próba ${unreadCountsRetryCount}/${MAX_UNREAD_COUNTS_RETRIES}`);
                    requestUnreadCounts();
                }, 2000);
            } else {
                console.warn('[OrderChatIntegration] Przekroczono limit prób pobierania liczników');
            }
            return;
        }

        unreadCountsRetryCount = 0;
        const orderIds = ordersList.map(o => o.id);
        socket.emit('order_chat:unread_counts', { orderIds });
    }

    /**
     * Odświeża dane - zamówienia i liczniki
     */
    async function refreshData() {
        await loadOrdersList();
        addChatButtonsToOrders();
    }

    /**
     * Aktualizuje badge z licznikiem dla konkretnego zamówienia
     */
    function updateChatBadge(orderId) {
        const badges = document.querySelectorAll(`[data-chat-badge="${orderId}"]`);
        const count = orderUnreadCounts[orderId] || 0;

        badges.forEach(badge => {
            if (count > 0) {
                badge.textContent = count > 99 ? '99+' : count;
                badge.style.display = 'inline-flex';
            } else {
                badge.style.display = 'none';
            }
        });
    }

    /**
     * Aktualizuje wszystkie badge
     */
    function updateAllChatBadges() {
        Object.keys(orderUnreadCounts).forEach(orderId => {
            updateChatBadge(orderId);
        });
        
        // Aktualizuj badge w nagłówku (suma wszystkich nieprzeczytanych)
        const headerBadge = document.getElementById('headerChatBadge');
        if (headerBadge) {
            let totalUnread = 0;
            Object.values(orderUnreadCounts).forEach(count => {
                totalUnread += count;
            });
            
            if (totalUnread > 0) {
                headerBadge.textContent = totalUnread > 99 ? '99+' : totalUnread;
                headerBadge.style.display = 'inline-flex';
                const headerBtn = document.getElementById('headerChatBtn');
                if (headerBtn) headerBtn.style.display = 'inline-flex';
            } else {
                headerBadge.style.display = 'none';
                const headerBtn = document.getElementById('headerChatBtn');
                if (headerBtn) headerBtn.style.display = 'none';
            }
        }
    }

    /**
     * Dodaje przyciski czatu do zamówień w tabeli/kartach
     */
    function addChatButtonsToOrders() {
        const path = window.location.pathname;
        const urlParams = new URLSearchParams(window.location.search);
        const hasOrderTab = !!(urlParams.get('tab') || urlParams.get('orderId'));
        const isMenuPage = path.includes('menu');
        const isIndexPage =
            (path.endsWith('order.html') || path.endsWith('index.html') || path.endsWith('/')) &&
            !hasOrderTab;
        
        if (isMenuPage || isIndexPage) {
            addChatButtonsToMenu();
        } else {
            addChatButtonToOrderDetail();
        }
    }

    /**
     * Dodaje przyciski czatu w widoku menu (lista zamówień)
     */
    function addChatButtonsToMenu() {
        // Znajdź wszystkie wiersze zamówień w tabeli
        const orderRows = document.querySelectorAll('tr[data-order-id], .order-item, .order-card');
        
        orderRows.forEach(row => {
            const orderId = row.dataset.orderId || extractOrderIdFromRow(row);
            if (!orderId || row.querySelector('.order-chat-btn')) return;

            const chatBtn = createChatButton(orderId, row);
            
            // Dodaj do odpowiedniej komórki/wiersza
            const actionsCell = row.querySelector('td:last-child, .order-actions, .actions-menu');
            if (actionsCell) {
                actionsCell.appendChild(chatBtn);
            } else {
                // Jeśli nie ma komórki akcji, dodaj jako ostatni element
                row.appendChild(chatBtn);
            }
        });
    }

    /**
     * Dodaje przycisk czatu w widoku szczegółowym zamówienia
     */
    function addChatButtonToOrderDetail() {
        // Sprawdź czy to strona szczegółowa zamówienia
        const urlParams = new URLSearchParams(window.location.search);
        const tabParam = urlParams.get('tab');
        
        if (!tabParam) return;

        // Sprawdź czy przycisk już istnieje (własny lub natywny przycisk strony)
        if (document.getElementById('order-chat-btn') || document.getElementById('headerChatBtn')) return;

        const orderId = tabParam;
        const orderName = document.querySelector('h1, .page-title')?.textContent || orderId;

        // Stwórz przycisk czatu w nagłówku
        const chatBtn = createHeaderChatButton(orderId, orderName);
        
        // Znajdź miejsce do wstawienia (obok przycisków w nagłówku)
        const headerActions = document.querySelector('.nav-group, .header-actions, .actions-bar');
        if (headerActions) {
            headerActions.appendChild(chatBtn);
        }
    }

    /**
     * Tworzy przycisk czatu dla menu
     */
    function createChatButton(orderId, contextElement) {
        const btn = document.createElement('button');
        btn.className = 'order-chat-btn nav-link';
        btn.style.cssText = `
            display: inline-flex;
            align-items: center;
            gap: 0.5rem;
            padding: 0.5rem 1rem;
            background: linear-gradient(135deg, #6366f1, #8b5cf6);
            color: white;
            border: none;
            border-radius: 0.5rem;
            cursor: pointer;
            font-size: 0.85rem;
            font-weight: 600;
            transition: all 0.2s;
            position: relative;
        `;
        btn.innerHTML = `
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path></svg>
            Czat
            <span class="chat-badge" data-chat-badge="${orderId}" style="
                display: ${orderUnreadCounts[orderId] ? 'inline-flex' : 'none'};
                position: absolute;
                top: -8px;
                right: -8px;
                background: #ef4444;
                color: white;
                font-size: 11px;
                font-weight: 700;
                min-width: 20px;
                height: 20px;
                border-radius: 10px;
                align-items: center;
                justify-content: center;
                padding: 0 6px;
                box-shadow: 0 2px 4px rgba(0,0,0,0.2);
                border: 2px solid white;
            ">${orderUnreadCounts[orderId] || 0}</span>
        `;

        const orderName = extractOrderNameFromRow(contextElement) || orderId;
        
        btn.onclick = (e) => {
            e.preventDefault();
            e.stopPropagation();
            openOrderChat(orderId, orderName);
        };

        return btn;
    }

    /**
     * Tworzy przycisk czatu dla nagłówka strony szczegółowej
     */
    function createHeaderChatButton(orderId, orderName) {
        const btn = document.createElement('button');
        btn.id = 'order-chat-btn';
        btn.className = 'nav-link';
        btn.style.cssText = `
            display: inline-flex;
            align-items: center;
            gap: 0.5rem;
            padding: 0.625rem 1rem;
            background: linear-gradient(135deg, #6366f1, #8b5cf6);
            color: white;
            border: none;
            border-radius: 0.5rem;
            cursor: pointer;
            font-size: 0.9rem;
            font-weight: 600;
            transition: all 0.2s;
            position: relative;
            box-shadow: 0 4px 14px rgba(99, 102, 241, 0.3);
        `;
        btn.innerHTML = `
            <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path></svg>
            Czat zamówienia
            <span class="chat-badge" data-chat-badge="${orderId}" id="header-chat-badge" style="
                display: ${orderUnreadCounts[orderId] ? 'inline-flex' : 'none'};
                position: absolute;
                top: -8px;
                right: -8px;
                background: #ef4444;
                color: white;
                font-size: 11px;
                font-weight: 700;
                min-width: 20px;
                height: 20px;
                border-radius: 10px;
                align-items: center;
                justify-content: center;
                padding: 0 6px;
                box-shadow: 0 2px 4px rgba(0,0,0,0.2);
                border: 2px solid white;
            ">${orderUnreadCounts[orderId] || 0}</span>
        `;

        btn.onclick = (e) => {
            e.preventDefault();
            e.stopPropagation();
            openOrderChat(orderId, orderName);
        };

        return btn;
    }

    /**
     * Otwiera czat w nowym oknie
     */
    function openOrderChat(orderId, orderName) {
        const department = CONFIG.department || 'magazyn';
        const url = `${CONFIG.chatPath}?orderId=${encodeURIComponent(orderId)}&orderName=${encodeURIComponent(orderName)}&department=${encodeURIComponent(department)}`;
        
        window.open(url, `chat_${orderId}`, 'width=900,height=700,scrollbars=yes,resizable=yes');

        // Wyślij zdarzenie przeczytania do serwera i zresetuj licznik lokalnie
        if (socket && orderUnreadCounts[orderId]) {
            socket.emit('order_chat:read', { orderId });
            orderUnreadCounts[orderId] = 0;
            updateChatBadge(orderId);
        }
    }

    /**
     * Wyciąga ID zamówienia z wiersza tabeli
     */
    function extractOrderIdFromRow(row) {
        // Spróbuj znaleźć link do zamówienia
        const link = row.querySelector('a[href*="tab="]');
        if (link) {
            const match = link.href.match(/tab=([^&]+)/);
            return match ? decodeURIComponent(match[1]) : null;
        }
        
        // Spróbuj znaleźć w data atrybutach
        const orderName = row.querySelector('.order-name, .order-card-name');
        if (orderName) {
            return orderName.textContent.trim();
        }

        return null;
    }

    /**
     * Wyciąga nazwę zamówienia z wiersza
     */
    function extractOrderNameFromRow(row) {
        const nameEl = row.querySelector('.order-name, .order-card-name, td:nth-child(2) a');
        return nameEl ? nameEl.textContent.trim() : null;
    }

    /**
     * Otwiera czat z nagłówka - dla wybranego zamówienia z URL
     */
    function openOrderChatFromHeader() {
        const urlParams = new URLSearchParams(window.location.search);
        const orderId = urlParams.get('tab') || urlParams.get('orderId');
        
        if (orderId) {
            const orderName = document.querySelector('h1, .page-title')?.textContent || orderId;
            openOrderChat(orderId, orderName);
        } else {
            alert('Wybierz zamówienie z listy aby otworzyć czat');
        }
    }

    // Eksportuj funkcje globalnie
    window.OrderChatIntegration = {
        init: init,
        openOrderChat: openOrderChat,
        openOrderChatFromHeader: openOrderChatFromHeader,
        refresh: refreshData,
        getUnreadCounts: function() { return orderUnreadCounts; }
    };

    // Automatycznie wykryj dział na podstawie ścieżki
    const path = window.location.pathname;
    if (path.includes('/progi/')) {
        init('progi');
    } else if (path.includes('/magazyn/')) {
        init('magazyn');
    }

})();
