/* Global Department Chat - With server-side read tracking, read receipts, MENTIONS, PRIVATE MESSAGES, REPLIES and GROUP CHATS */

// Use single global socket connection
if (!window._globalChatSocket) {
    window._globalChatSocket = null;
}

if (typeof GlobalDepartmentChat === 'undefined') {
    window.GlobalDepartmentChat = class GlobalDepartmentChat {
        constructor() {
            this.socket = null;
            this.currentUser = '';
            this.currentDept = '';
            this.clientIP = '';
            this.bubbleOpen = false;

            // Chat State
            this.currentView = 'contacts';
            this.activeRoom = null;
            this.activeTargetIp = null;
            this.activeTargetName = null;
            this.activeGroupId = null; // New for groups

            // Reply State
            this.replyingTo = null;

            // Data Stores
            this.messageIds = new Set();
            this.allUsers = [];
            this.onlineUsers = []; // Track currently online users
            this.groups = {}; // New: Groups storage

            // Read Status & Unread Counts

            // Private/Group Chat Data
            this.privateReadPositions = {};
            this.privateUnreadCounts = {};
            this.groupReadPositions = {}; // New for groups
            this.groupUnreadCounts = {}; // New for groups

            this.isCreatingGroup = false;
            this.isManagingGroup = false;
            this.managedGroupId = null;
            this.selectedGroupMembers = new Set();

            // Optimization: Cache Audio Context
            this._audioCtx = null;

            // Optimization: Throttled rendering
            this._renderTimeout = null;

            // Order Tag State (for # tagging)
            this.orderTagState = null; // null, 'department', 'type', 'orders'
            this.orderTagDepartment = null;
            this.orderTagType = null;
            this.orderTagCache = {};

            // Image Upload State
            this.pendingImage = null; // { file: File, previewUrl: string }

            this.init();
        }

        async init() {
            // Fetch user identity
            await this.fetchUserIdentity();

            // Connect to Socket.io
            this.connectSocket();

            // Create UI
            this.createChatUI();
            this.renderContacts();

            // Add CSS styles
            this.addStyles();

            // Request notification permission
            this.requestNotificationPermission();

            // Restore previous chat state if any
            // Restore UI state (open/minimized) immediately
            this.restoreUIState();

            // Check if chat should be hidden
            this.checkHiddenState();

            // Note: actual room restoration happens in 'chat_init' event
            // to ensure we have necessary data (groups, user info)
        }

        // --- State Management ---

        restoreUIState() {
            // Restore open/minimized state from localStorage
            const wasOpen = localStorage.getItem('chat_isOpen');
            if (wasOpen === 'true') {
                const bubble = document.getElementById('chat-bubble');
                if (bubble) {
                    // Remove minimized class if it exists (default HTML might have it or not)
                    // We assume default is hidden/minimized, so we open it
                    bubble.classList.remove('minimized');

                    // Ensure chat body is visible
                    const body = document.getElementById('chat-body');
                    if (body) body.style.display = 'flex';

                    const footer = document.getElementById('chat-footer');
                    if (footer) footer.style.display = 'flex'; // or 'block' depending on CSS

                    const toggle = document.getElementById('chat-toggle-btn');
                    if (toggle) toggle.textContent = '–';
                }
            }
        }

        restoreActiveRoom() {
            // Check what view was last active
            const savedView = localStorage.getItem('chat_currentView');
            const savedRoom = localStorage.getItem('chat_activeRoom');

            // If contacts view was active, show contacts
            if (savedView === 'contacts') {
                this.showContacts();
                return;
            }

            if (!savedRoom || savedRoom === 'global') {
                this.showContacts();
                return;
            }

            if (savedRoom.startsWith('private_')) {
                const targetName = localStorage.getItem('chat_activeTargetName');
                if (targetName) {
                    this.switchToPrivate(targetName);
                } else {
                    this.showContacts();
                }
            } else if (savedRoom.startsWith('group_')) {
                const groupId = localStorage.getItem('chat_activeGroupId');
                // Verify we actually have this group in this.groups (loaded in chat_init)
                if (groupId && this.groups && this.groups[groupId]) {
                    this.switchToGroup(groupId);
                } else {
                    this.showContacts();
                }
            } else {
                this.showContacts();
            }
        }

        restoreChatState() {
            // Compatibility method if called from elsewhere, but better to use split methods
            this.restoreUIState();
            // We cannot reliably call restoreActiveRoom here without knowing if data is loaded.
            // If this is called after init, it might be safe.
            if (this.currentUser) {
                this.restoreActiveRoom();
            }
        }

        saveChatState() {
            const bubble = document.getElementById('chat-bubble');
            const isOpen = bubble && !bubble.classList.contains('minimized');
            localStorage.setItem('chat_isOpen', isOpen);
            localStorage.setItem('chat_currentView', this.currentView);
            localStorage.setItem('chat_activeRoom', this.activeRoom);

            if (this.activeRoom.startsWith('private_')) {
                localStorage.setItem('chat_activeTargetName', this.activeTargetName);
            }
            if (this.activeRoom && this.activeRoom.startsWith('group_')) {
                localStorage.setItem('chat_activeGroupId', this.activeGroupId);
            }
        }

        async hideChat() {
            if (
                await confirm(
                    'Czy na pewno chcesz całkowicie ukryć czat na tej sesji? Możesz go przywrócić odświeżając stronę lub w ustawieniach (jeśli dostępne).',
                )
            ) {
                const bubble = document.getElementById('chat-bubble');
                if (bubble) {
                    bubble.classList.add('chat-hidden');
                    localStorage.setItem('chat_isTotallyHidden', 'true');
                }
            }
        }

        checkHiddenState() {
            const isHidden = localStorage.getItem('chat_isTotallyHidden');
            if (isHidden === 'true') {
                const bubble = document.getElementById('chat-bubble');
                if (bubble) bubble.classList.add('chat-hidden');
            }
        }
        requestNotificationPermission() {
            if ('Notification' in window && Notification.permission === 'default') {
                Notification.requestPermission();
            }
        }

        showNotification(title, body, tag = 'chat-notification') {
            const bubble = document.getElementById('chat-bubble');
            const isMinimized = bubble && bubble.classList.contains('minimized');

            // Show notification if page is hidden OR chat is minimized
            if (
                (document.hidden || isMinimized) &&
                'Notification' in window &&
                Notification.permission === 'granted'
            ) {
                const notification = new Notification(title, {
                    body,
                    tag,
                    requireInteraction: false,
                });
                notification.onclick = () => {
                    window.focus();
                    this.openChat();
                    notification.close();
                };
                setTimeout(() => notification.close(), 5000);
            }
        }

        getAudioCtx() {
            if (!this._audioCtx) {
                this._audioCtx = new (window.AudioContext || window.webkitAudioContext)();
            }
            if (this._audioCtx.state === 'suspended') {
                this._audioCtx.resume();
            }
            return this._audioCtx;
        }

        playNotificationSound() {
            try {
                const audioContext = this.getAudioCtx();
                const oscillator = audioContext.createOscillator();
                const gainNode = audioContext.createGain();
                oscillator.connect(gainNode);
                gainNode.connect(audioContext.destination);
                oscillator.frequency.value = 800;
                oscillator.type = 'sine';
                gainNode.gain.value = 0.1;
                oscillator.start();
                setTimeout(() => {
                    oscillator.stop();
                }, 150);
            } catch (e) {}
        }

        playPrivateSound() {
            try {
                const audioContext = this.getAudioCtx();
                const oscillator = audioContext.createOscillator();
                const gainNode = audioContext.createGain();
                oscillator.connect(gainNode);
                gainNode.connect(audioContext.destination);
                oscillator.frequency.value = 1200;
                oscillator.type = 'sine';
                gainNode.gain.value = 0.1;
                oscillator.start();
                setTimeout(() => {
                    oscillator.stop();
                }, 100);
            } catch (e) {}
        }

        updateUnreadBadge() {
            const badge = document.getElementById('chat-unread-badge');

            let totalUnread = 0;
            Object.values(this.privateUnreadCounts).forEach((count) => (totalUnread += count));
            Object.values(this.groupUnreadCounts).forEach((count) => (totalUnread += count));

            if (badge) {
                if (totalUnread > 0) {
                    badge.textContent = totalUnread > 99 ? '99+' : totalUnread;
                    badge.style.display = 'flex';
                    badge.classList.remove('pulse-animation');
                    void badge.offsetWidth;
                    badge.classList.add('pulse-animation');
                } else {
                    badge.style.display = 'none';
                }
            }
        }

        markMessagesAsRead() {
            if (this.activeRoom && this.activeRoom.startsWith('private_')) {
                // Private Chat Read
                const targetNick = this.activeTargetName;
                if ((this.privateUnreadCounts[targetNick] || 0) > 0) {
                    const timestamp = Date.now();

                    if (!this.privateReadPositions[targetNick])
                        this.privateReadPositions[targetNick] = 0;
                    this.privateReadPositions[targetNick] = timestamp;

                    this.privateUnreadCounts[targetNick] = 0;
                    this.updateUnreadBadge();
                    if (this.socket && this.socket.connected) {
                        this.socket.emit('mark_read', {
                            timestamp,
                            user: this.currentUser,
                            targetNick: targetNick,
                        });
                    }
                    localStorage.setItem(`chat_lastRead_private_${targetNick}`, timestamp);
                }
            } else if (this.activeRoom && this.activeRoom.startsWith('group_')) {
                if ((this.groupUnreadCounts[this.activeGroupId] || 0) > 0) {
                    const timestamp = Date.now();
                    this.groupReadPositions[this.activeGroupId] = timestamp;
                    this.groupUnreadCounts[this.activeGroupId] = 0;
                    this.updateUnreadBadge();
                    if (this.socket && this.socket.connected) {
                        this.socket.emit('mark_read', {
                            timestamp,
                            user: this.currentUser,
                            groupId: this.activeGroupId,
                        });
                    }
                    localStorage.setItem(`chat_lastRead_group_${this.activeGroupId}`, timestamp);
                }
            }
        }

        markMessagesAsReadButKeepDivider() {
            this.markMessagesAsRead();
        }

        removeDivider() {
            const divider = document.getElementById('unread-divider');
            if (divider) divider.remove();
        }

        async fetchUserIdentity() {
            const serverUrl = window.CONFIG.API_URL;
            try {
                const user = await this.waitForAuthUser();
                if (user) {
                    this.currentUser = user.username;
                    this.currentDept = user.department || 'Ogólny';
                    console.log(`[Chat] Logged in as: ${this.currentUser} (${this.currentDept})`);

                    const usersResponse = await fetch(`${serverUrl}/api/auth/users`);
                    if (usersResponse.ok) {
                        const users = await usersResponse.json();
                        this.allUsers = users.map((u) => ({
                            nick: u.username,
                            dept: u.department || 'Ogólny',
                            avatar: u.avatar,
                        }));
                        this.renderContacts();
                    }
                    return;
                }
            } catch (e) {
                console.warn('User identity fetch failed, using fallbacks:', e);
            }
            this.fallbackToDOM();
        }

        waitForAuthUser() {
            if (window.currentUser) return Promise.resolve(window.currentUser);
            if (window.auth) return Promise.resolve(window.auth.user || null);

            return new Promise((resolve) => {
                window.addEventListener(
                    'auth-ready',
                    (event) => resolve(event.detail?.user || null),
                    { once: true },
                );
            });
        }

        getDepartmentFromDOM() {
            return document.getElementById('user-dept')?.value || 'Ogólny';
        }
        fallbackToDOM() {
            this.currentUser = document.getElementById('user-nick')?.value || 'Użytkownik';
            this.currentDept = document.getElementById('user-dept')?.value || 'Gość';
        }

        loadSharedSocketClient() {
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

        async connectSocket() {
            if (window._globalChatSocket && window._globalChatSocket.connected) {
                this.socket = window._globalChatSocket;
            } else {
                const socketClient = await this.loadSharedSocketClient();
                this.socket = await socketClient.getSocket({
                    url: window.CONFIG.API_URL || window.location.origin,
                });
                window._globalChatSocket = this.socket;
            }

            if (this.socket._departmentChatListenersAttached) {
                this.socket.emit('request_chat_init');
                return;
            }
            this.socket._departmentChatListenersAttached = true;

            // --- GLOBAL & INIT ---
            this.socket.on('chat_init', (data) => {
                console.log('[Client] Chat init received:', data);
                // Do NOT override this.currentUser - use session data already fetched in fetchUserIdentity
                this.clientIP = data.ip;

                // Set online users immediately from init payload (available on refresh!)
                if (data.onlineUsers) {
                    this.onlineUsers = data.onlineUsers;
                }

                this.privateReadPositions = data.privateReadPositions || {};

                // Use Server-Calculated Unread Counts (Robustness Fix)
                this.privateUnreadCounts = data.privateUnreadCounts || {};
                this.groupUnreadCounts = data.groupUnreadCounts || {};

                // Groups Init
                this.groups = data.groups || {};
                this.groupReadPositions = data.groupReadPositions || {};

                // Initialize empty unread counts for groups if needed
                Object.keys(this.groups).forEach((groupId) => {
                    if (!this.groupUnreadCounts[groupId]) {
                        this.groupUnreadCounts[groupId] = 0;
                    }
                });

                // Join group rooms (client-side logic is passive, server handles joining usually, but we need to listen)
                // Actually server makes socket join room. Client just reacts to messages.

                this.updateUnreadBadge();

                // Update header status immediately (shows online count right after refresh)
                this.updateChatHeaderStatus();

                // Refresh contacts to ensure correct identity and online status in list
                if (document.getElementById('view-contacts').style.display !== 'none') {
                    this.renderContacts();
                }
                // Attempt to restore the active room now that we have data (groups, user)
                this.restoreActiveRoom();
            });

            this.socket.emit('request_chat_init');

            this.socket.on('online_users', (users) => {
                this.onlineUsers = users || [];
                this.updateChatHeaderStatus();
                // Re-render contacts if visible to update status dots
                if (document.getElementById('view-contacts').style.display !== 'none') {
                    this.renderContacts();
                }
            });


            // --- PRIVATE CHAT EVENTS ---
            this.socket.on('private_message', (data) => {
                const isSelf = data.sender === this.currentUser;
                const partnerNick = isSelf ? data.target : data.sender;
                const privateRoomId = `private_${partnerNick}`;

                if (this.activeRoom === privateRoomId) {
                    const isClosed =
                        document.getElementById('chat-bubble').classList.contains('minimized') ||
                        document.hidden;
                    if (!isSelf && isClosed) {
                        if ((this.privateUnreadCounts[partnerNick] || 0) === 0)
                            this.insertUnreadDivider();
                        this.privateUnreadCounts[partnerNick] =
                            (this.privateUnreadCounts[partnerNick] || 0) + 1;
                        this.updateUnreadBadge();
                        this.playPrivateSound();
                        this.showNotification(`Priv: ${data.sender}`, data.text);
                    } else if (!isSelf) {
                        this.socket.emit('mark_read', {
                            timestamp: data.timestamp,
                            user: this.currentUser,
                            targetNick: partnerNick,
                        });
                    }
                    this.displayMessage(data);
                } else if (!isSelf) {
                    this.privateUnreadCounts[partnerNick] =
                        (this.privateUnreadCounts[partnerNick] || 0) + 1;
                    this.updateUnreadBadge();
                    this.playPrivateSound();
                    this.showNotification(`Priv od ${data.sender}`, data.text);
                }

                // Optimized: Throttle UI update
                this.scheduleRenderContacts();
            });

            this.socket.on('private_history', (data) => {
                if (this.activeRoom === `private_${data.targetNick}`) {
                    this.renderHistory(data.history, data.lastReadTimestamp);
                    const unread = data.history.filter(
                        (m) =>
                            m.timestamp > data.lastReadTimestamp && m.sender !== this.currentUser,
                    );
                    this.privateUnreadCounts[data.targetNick] = unread.length;
                    this.updateUnreadBadge();

                    const bubble = document.getElementById('chat-bubble');
                    if (bubble && !bubble.classList.contains('minimized') && unread.length > 0) {
                        setTimeout(() => this.markMessagesAsReadButKeepDivider(), 500);
                    }
                }
            });

            // --- GROUP CHAT EVENTS ---

            this.socket.on('group_added', (groupData) => {
                // New group created or added to
                this.groups[groupData.id] = groupData;
                this.socket.emit('join_group_room', { groupId: groupData.id });

                // If viewing contacts, refresh
                if (document.getElementById('view-contacts').style.display !== 'none') {
                    this.renderContacts();
                }
            });

            this.socket.on('group_message', (data) => {
                console.log('[Client] Received group_message:', data);
                const isSelf = data.user === this.currentUser;
                const groupId = data.groupId;
                const groupRoomId = `group_${groupId}`;
                const groupName = this.groups[groupId] ? this.groups[groupId].name : 'Grupa';

                if (this.activeRoom === groupRoomId) {
                    const isClosed =
                        document.getElementById('chat-bubble').classList.contains('minimized') ||
                        document.hidden;
                    if (!isSelf && isClosed) {
                        if ((this.groupUnreadCounts[groupId] || 0) === 0)
                            this.insertUnreadDivider();
                        this.groupUnreadCounts[groupId] =
                            (this.groupUnreadCounts[groupId] || 0) + 1;
                        this.updateUnreadBadge();
                        this.playPrivateSound();
                        this.showNotification(`${groupName}: ${data.user}`, data.text);
                    } else if (!isSelf) {
                        this.socket.emit('mark_read', {
                            timestamp: data.timestamp,
                            user: this.currentUser,
                            groupId: groupId,
                        });
                    }
                    this.displayMessage(data);
                } else if (!isSelf) {
                    this.groupUnreadCounts[groupId] = (this.groupUnreadCounts[groupId] || 0) + 1;
                    this.updateUnreadBadge();
                    this.playPrivateSound();
                    this.showNotification(`${groupName}: ${data.user}`, data.text);
                }

                // Optimized: Throttle UI update
                this.scheduleRenderContacts();
            });

            this.socket.on('group_history', (data) => {
                if (this.activeRoom === `group_${data.groupId}`) {
                    this.renderHistory(data.history, data.lastReadTimestamp);
                    const unread = data.history.filter(
                        (m) => m.timestamp > data.lastReadTimestamp && m.user !== this.currentUser,
                    );
                    this.groupUnreadCounts[data.groupId] = unread.length;
                    this.updateUnreadBadge();

                    const bubble = document.getElementById('chat-bubble');
                    if (bubble && !bubble.classList.contains('minimized') && unread.length > 0) {
                        setTimeout(() => this.markMessagesAsReadButKeepDivider(), 500);
                    }
                }
            });

            this.socket.on('group_updated', (groupData) => {
                const wasInGroup = !!this.groups[groupData.id];
                const isNowInGroup = groupData.members.includes(this.currentUser);

                this.groups[groupData.id] = groupData;

                if (isNowInGroup && !wasInGroup) {
                    this.socket.emit('join_group_room', { groupId: groupData.id });
                }

                if (!isNowInGroup) {
                    delete this.groups[groupData.id];
                    if (this.activeRoom === `group_${groupData.id}`) {
                        this.showContacts();
                    }
                } else if (this.activeRoom === `group_${groupData.id}`) {
                    this.updateChatHeaderStatus();
                }

                if (document.getElementById('view-contacts').style.display !== 'none') {
                    this.renderContacts();
                }
            });

            this.socket.on('group_deleted', (data) => {
                const groupId = data && data.groupId;
                if (!groupId) return;

                delete this.groups[groupId];
                delete this.groupUnreadCounts[groupId];
                delete this.groupReadPositions[groupId];

                if (this.activeRoom === `group_${groupId}`) {
                    this.showContacts();
                } else if (document.getElementById('view-contacts').style.display !== 'none') {
                    this.renderContacts();
                }

                this.updateUnreadBadge();
            });
        }

        // --- UI RENDERING & LOGIC ---

        createChatUI() {
            if (document.getElementById('chat-bubble')) return;

            const bubbleHTML = `
            <div id="chat-bubble" class="chat-bubble minimized">
                <div class="chat-header">
                    <div class="header-title-Area" onclick="window.globalChat.toggle()">
                        <button id="chat-back-btn" class="icon-btn" onclick="event.stopPropagation(); window.globalChat.showContacts()" title="Wróć do listy" 
                                style="display:none; margin-right:8px; width:28px; height:28px; border-radius:50%; align-items:center; justify-content:center; padding:0; font-size:14px; background:rgba(255,255,255,0.2); border:none; cursor:pointer;">⬅️</button>
                        <span id="chat-title">👥 Kontakty</span>
                    </div>
                    <div class="chat-header-right">
                         <button id="manage-group-btn" class="icon-btn" onclick="event.stopPropagation(); window.globalChat.toggleGroupManagementMode()" title="Zarządzaj grupą" 
                                 style="display:none; background:rgba(255,255,255,0.2);">⚙️</button>
                         <button id="contacts-btn" class="icon-btn" onclick="window.globalChat.toggleUserList()" title="Kontakty / Grupy" style="display:none">👥</button>
                        <span id="chat-unread-badge" class="unread-badge" style="display: none;">0</span>
                        <span class="toggle-icon" onclick="window.globalChat.toggle()">▲</span>
                        <button id="chat-hide-btn" class="icon-btn" onclick="event.stopPropagation(); window.globalChat.hideChat()" title="Ukryj czat całkowicie" 
                                style="margin-left:8px; background:rgba(255,0,0,0.3);">✕</button>
                    </div>
                </div>
                
                <div class="chat-body">
                    <!-- Global/Private/Group Chat View -->
                    <div id="view-chat" class="view-panel" style="display:none;">
                         <div id="chat-messages" class="chat-messages"></div>
                         
                         <!-- Reply Banner -->
                         <div id="reply-banner" class="reply-banner" style="display:none;">
                            <div class="reply-info">
                                <span class="reply-to-label">Odpowiedź do <b id="reply-to-user">User</b></span>
                                <span class="reply-text-preview" id="reply-text-preview">...</span>
                            </div>
                            <button class="reply-cancel-btn" onclick="window.globalChat.cancelReply()">✕</button>
                         </div>

                         <div class="chat-footer">
                            <!-- Image Preview Area -->
                            <div id="image-preview-area" class="image-preview-area" style="display:none;">
                                <img id="image-preview-img" src="" alt="Podgląd">
                                <div class="image-preview-buttons">
                                    <button class="image-preview-edit" onclick="window.globalChat.openImageEditor()" title="Edytuj obraz">✏️</button>
                                    <button class="image-preview-cancel" onclick="window.globalChat.cancelImageUpload()">✕</button>
                                </div>
                            </div>
                            <div class="chat-input-row">
                                <button class="attach-btn" onclick="document.getElementById('chat-image-input').click()" title="Dodaj zdjęcie">📎</button>
                                <input type="file" id="chat-image-input" accept="image/jpeg,image/png,image/gif,image/webp" style="display:none" onchange="window.globalChat.handleImageSelect(event)">
                                <input type="text" id="chat-input" placeholder="Wpisz wiadomość..." onpaste="window.globalChat.handlePaste(event)" />
                                <div id="mention-suggestions" class="mention-suggestions" style="display:none;"></div>
                                <button onclick="window.globalChat.send()">Wyślij</button>
                            </div>
                        </div>
                    </div>
                    
                    <!-- Contacts & Groups List View -->
                     <div id="view-contacts" class="view-panel active" style="display:flex;">
                        <div class="contacts-header" style="flex-direction:row; display:flex; gap:5px;">
                            <input type="text" id="contacts-search" placeholder="Szukaj..." oninput="window.globalChat.filterContacts()">
                        </div>
                         <div class="create-group-area">
                             <button id="create-group-btn" onclick="window.globalChat.toggleGroupCreationMode()">+ Utwórz Grupę</button>
                             
                             <div id="group-creation-panel" style="display:none;">
                                 <input type="text" id="new-group-name" placeholder="Nazwa grupy..." />
                                 <div id="group-creation-actions">
                                     <button id="group-action-confirm" class="confirm-btn" onclick="window.globalChat.confirmGroupAction()">✓ Utwórz</button>
                                     <button class="cancel-btn" onclick="window.globalChat.cancelGroupAction()">✕ Anuluj</button>
                                 </div>
                                 <div id="group-select-hint-text" class="group-select-hint">Wybierz osoby z listy poniżej:</div>
                             </div>
                         </div>
                        <div id="groups-list" class="groups-list">
                            <!-- Groups injected here -->
                        </div>
                        <div id="contacts-list" class="contacts-list">
                            <!-- Users injected here -->
                        </div>
                    </div>
                </div>
            </div>

            <!-- Mention Modal -->
            <div id="mention-alert-modal" class="mention-modal" style="display:none;">
                <div class="mention-modal-content">
                    <h3>⚠️ Oznaczono Cię w wiadomości!</h3>
                    <p><strong>Użytkownik:</strong> <span id="mention-from"></span></p>
                    <div id="mention-text" class="mention-text-content"></div>
                    <button class="mention-close-btn" onclick="window.globalChat.closeMentionModal()">Zamknij</button>
                </div>
            </div>
        `;

            document.body.insertAdjacentHTML('beforeend', bubbleHTML);
            this.applyStaticChatLabels();
            this.addInputListeners();
        }

        applyStaticChatLabels() {
            const labels = [
                ['chat-back-btn', 'Wróć'],
                ['manage-group-btn', 'Zarządzaj grupą'],
                ['contacts-btn', 'Kontakty'],
                ['chat-title', 'Wiadomości'],
                ['create-group-btn', '+ Nowa grupa'],
                ['group-action-confirm', 'Utwórz'],
            ];

            labels.forEach(([id, text]) => {
                const element = document.getElementById(id);
                if (!element) return;
                element.textContent = text;
                element.setAttribute('title', text);
            });

            const search = document.getElementById('contacts-search');
            if (search) search.placeholder = 'Szukaj rozmowy...';

            const groupName = document.getElementById('new-group-name');
            if (groupName) groupName.placeholder = 'Nazwa grupy...';

            const input = document.getElementById('chat-input');
            if (input) input.placeholder = 'Napisz wiadomość...';

            const sendButton = document.querySelector('.chat-input-row button:last-child');
            if (sendButton) sendButton.textContent = 'Wyślij';

            const hint = document.getElementById('group-select-hint-text');
            if (hint) hint.textContent = 'Zaznacz osoby na liście poniżej';

            const cancelButton = document.querySelector('#group-creation-actions .cancel-btn');
            if (cancelButton) cancelButton.textContent = 'Anuluj';
        }

        addInputListeners() {
            const inputEl = document.getElementById('chat-input');
            if (inputEl) {
                inputEl.addEventListener('input', (e) => this.handleInput(e));
                inputEl.addEventListener('keydown', (e) => this.handleKeyDown(e));
                inputEl.addEventListener('keypress', (e) => {
                    if (
                        e.key === 'Enter' &&
                        document.getElementById('mention-suggestions').style.display === 'none'
                    ) {
                        this.send();
                    }
                });
            }
        }

        addStyles() {
            if (document.getElementById('chat-styles')) return;

            const styles = `
            <style id="chat-styles">
                /* Base Styles preserved... */
                .chat-bubble {
                    position: fixed; bottom: 20px; right: 20px; width: 380px;
                    background: white; border-radius: 12px;
                    box-shadow: 0 4px 20px rgba(0,0,0,0.15);
                    display: flex; flex-direction: column; z-index: 100001;
                    font-family: 'Segoe UI', sans-serif; overflow: hidden;
                    transition: height 0.3s ease;
                }
                .chat-bubble.minimized { height: 50px; }
                .chat-bubble:not(.minimized) { height: 600px; }
                
                /* Header / Body same as before */
                .chat-header {
                    background: linear-gradient(135deg, #4f46e5 0%, #7c3aed 100%);
                    color: white; padding: 0 16px; height: 50px;
                    display: flex; justify-content: space-between; align-items: center;
                    user-select: none;
                }
                .header-title-Area { flex: 1; cursor: pointer; font-weight: 600; font-size: 15px; display: flex; align-items: center; height: 100%; }
                .chat-header-right { display: flex; align-items: center; gap: 12px; }
                .icon-btn { background: rgba(255,255,255,0.2); border: none; color: white; width: 28px; height: 28px; border-radius: 50%; cursor: pointer; display: flex; align-items: center; justify-content: center; font-size: 14px; transition: 0.2s; }
                .icon-btn:hover { background: rgba(255,255,255,0.3); }
                #chat-hide-btn { display: none !important; }
                @media (max-width: 768px) {
                    #chat-bubble,
                    .chat-bubble { display: none !important; }
                }
                .unread-badge { background: #ef4444; color: white; font-size: 11px; min-width: 18px; height: 18px; border-radius: 9px; display: flex; align-items: center; justify-content: center; padding: 0 5px; font-weight: 700; }
                .toggle-icon { cursor: pointer; font-size: 12px; transition: transform 0.3s; padding: 5px; }
                .chat-bubble.minimized .toggle-icon { transform: rotate(180deg); }
                .chat-body { flex: 1; display: flex; flex-direction: column; overflow: hidden; background: #f8fafc; }
                .view-panel { flex: 1; display: flex; flex-direction: column; width: 100%; height: 100%; }
                .chat-messages { flex: 1; padding: 15px; overflow-y: auto; display: flex; flex-direction: column; gap: 12px; }
                
                /* Message Styles */
                .message { max-width: 85%; padding: 10px 14px; border-radius: 16px; font-size: 14px; line-height: 1.45; position: relative; box-shadow: 0 1px 2px rgba(0,0,0,0.05); }
                .message:hover .reply-btn { opacity: 1; pointer-events: auto; }
                .message-self { align-self: flex-end; background: #4f46e5; color: white; border-bottom-right-radius: 4px; }
                .message-others { align-self: flex-start; background: white; color: #1e293b; border-bottom-left-radius: 4px; border: 1px solid #e2e8f0; }
                .message-info { font-size: 10px; margin-bottom: 4px; opacity: 0.8; font-weight: 600; display: block; }
                .reply-btn { position: absolute; top: 50%; transform: translateY(-50%); width: 24px; height: 24px; border-radius: 50%; background: #e2e8f0; color: #64748b; border: none; cursor: pointer; display: flex; align-items: center; justify-content: center; font-size: 14px; opacity: 0; pointer-events: none; transition: 0.2s; }
                .reply-btn:hover { background: #cbd5e0; color: #1e293b; }
                .message-self .reply-btn { left: -32px; }
                .message-others .reply-btn { right: -32px; }
                .message-quote { background: rgba(0,0,0,0.05); padding: 5px 8px; border-radius: 6px; border-left: 3px solid rgba(0,0,0,0.2); margin-bottom: 6px; font-size: 12px; cursor: pointer; user-select: none; }
                .message-self .message-quote { background: rgba(0,0,0,0.1); border-left-color: rgba(255,255,255,0.4); }
                .message-quote:hover { opacity: 0.8; }
                
                /* Footer inputs */
                /* Footer inputs */
                .chat-footer { padding: 10px; background: white; border-top: 1px solid #e2e8f0; display: flex; flex-direction: column; gap: 8px; position: relative; box-sizing: border-box; }
                .chat-footer input { flex: 1; padding: 10px 16px; border: 1px solid #cbd5e0; border-radius: 20px; outline: none; transition: 0.2s; min-width: 0; }
                .chat-footer input:focus { border-color: #4f46e5; box-shadow: 0 0 0 2px rgba(79, 70, 229, 0.1); }
                .chat-footer button { background: #4f46e5; color: white; border: none; padding: 0 16px; border-radius: 20px; font-weight: 600; cursor: pointer; flex-shrink: 0; height: 36px; display: flex; align-items: center; justify-content: center; }
                .chat-footer button:hover { background: #4338ca; }
                
                /* Reply Banner */
                .reply-banner { background: #f1f5f9; padding: 8px 12px; border-top: 1px solid #e2e8f0; display: flex; justify-content: space-between; align-items: center; font-size: 12px; animation: slideUp 0.2s; }
                @keyframes slideUp { from { transform: translateY(100%); } to { transform: translateY(0); } }
                .reply-info { display: flex; flex-direction: column; overflow: hidden; }
                .reply-to-label { font-weight: 600; color: #475569; }
                .reply-text-preview { color: #64748b; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 250px; }
                .reply-cancel-btn { background: none; border: none; font-size: 16px; color: #94a3b8; cursor: pointer; }
                .reply-cancel-btn:hover { color: #ef4444; }

                /* Contacts & Groups */
                .contacts-header { padding: 12px; background: white; border-bottom: 1px solid #e2e8f0; }
                .contacts-header input { width: 100%; padding: 8px 12px; border: 1px solid #cbd5e0; border-radius: 6px; outline: none; }
                .contacts-list { flex: 1; overflow-y: auto; padding: 8px; }
                
                .create-group-area { padding: 8px 12px; background: #fff; border-bottom: 1px solid #e2e8f0; }
                #create-group-btn { width: 100%; padding: 8px; background: #e0e7ff; color: #4338ca; border: 1px dashed #6366f1; border-radius: 8px; cursor: pointer; font-weight: 600; transition: 0.2s; }
                #create-group-btn:hover { background: #c7d2fe; }
                
                #group-creation-panel { margin-top: 10px; display: flex; flex-direction: column; gap: 8px; animation: slideDown 0.2s; }
                @keyframes slideDown { from { opacity: 0; transform: translateY(-10px); } to { opacity: 1; transform: translateY(0); } }
                #new-group-name { padding: 8px; border: 1px solid #cbd5e0; border-radius: 6px; }
                #group-creation-actions { display: flex; gap: 8px; }
                #group-creation-actions button { flex: 1; padding: 6px; border: none; border-radius: 6px; cursor: pointer; color: white; font-size: 12px; font-weight: 600; }
                .confirm-btn { background: #22c55e; }
                .cancel-btn { background: #94a3b8; }
                .group-select-hint { font-size: 11px; color: #64748b; text-align: center; }
                
                .contact-item { display: flex; align-items: center; padding: 10px; background: white; border-radius: 8px; margin-bottom: 6px; cursor: pointer; transition: 0.2s; border: 1px solid transparent; position: relative; }
                .contact-item:hover { transform: translateY(-1px); box-shadow: 0 2px 5px rgba(0,0,0,0.05); border-color: #e2e8f0; }
                .contact-avatar { width: 36px; height: 36px; background: #e0e7ff; color: #4f46e5; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-weight: 700; margin-right: 12px; font-size: 14px; }
                .group-avatar { background: #fce7f3; color: #db2777; }
                .contact-info { flex: 1; }
                .contact-name { font-weight: 600; color: #1e293b; font-size: 14px; }
                .contact-dept { font-size: 12px; color: #64748b; }
                .contact-status { width: 8px; height: 8px; border-radius: 50%; background: #cbd5e0; }
                
                /* Selection Checkbox */
                .user-checkbox { display: none; margin-right: 10px; width: 18px; height: 18px; accent-color: #4f46e5; }
                .user-checkbox.visible { display: block; }

                .mention-modal { position: fixed; top: 0; left: 0; width: 100%; height: 100%; background: rgba(0,0,0,0.6); z-index: 10001; display: flex; justify-content: center; align-items: center; backdrop-filter: blur(4px); }
                .mention-modal-content { background: white; padding: 25px; border-radius: 12px; width: 90%; max-width: 400px; text-align: center; animation: pop 0.3s cubic-bezier(0.34, 1.56, 0.64, 1); }
                .mention-text-content { background: #f1f5f9; padding: 12px; border-radius: 8px; margin: 15px 0; text-align: left; border-left: 3px solid #6366f1; }
                .mention-close-btn { background: #4f46e5; color: white; border: none; padding: 10px 24px; border-radius: 8px; font-weight: 600; cursor: pointer; }
                
                .mention-suggestions { position: absolute; bottom: 60px; left: 10px; width: 200px; background: white; border: 1px solid #e2e8f0; border-radius: 8px; box-shadow: 0 -4px 15px rgba(0,0,0,0.1); max-height: 220px; overflow-y: auto; z-index: 10005; display: none; }
                .suggestion-item { padding: 8px 12px; cursor: pointer; display: flex; justify-content: space-between; border-bottom: 1px solid #f1f5f9; }
                .suggestion-item:hover, .suggestion-item.selected { background: #f8fafc; }
                
                /* Order Tag Suggestions */
                .order-suggestions { position: absolute; bottom: 60px; left: 10px; right: 10px; background: white; border: 1px solid #e2e8f0; border-radius: 10px; box-shadow: 0 -4px 20px rgba(0,0,0,0.15); max-height: 280px; overflow-y: auto; z-index: 10006; display: none; }
                .order-suggestion-header { display: flex; align-items: center; justify-content: space-between; padding: 10px 12px; background: linear-gradient(135deg, #4f46e5 0%, #7c3aed 100%); color: white; font-weight: 600; font-size: 13px; border-radius: 9px 9px 0 0; position: sticky; top: 0; z-index: 1; }
                .order-back-btn { background: rgba(255,255,255,0.2); border: none; color: white; width: 24px; height: 24px; border-radius: 50%; cursor: pointer; font-size: 12px; display: flex; align-items: center; justify-content: center; transition: 0.2s; }
                .order-back-btn:hover { background: rgba(255,255,255,0.35); }
                .order-suggestion-item { padding: 10px 14px; cursor: pointer; display: flex; align-items: center; gap: 10px; border-bottom: 1px solid #f1f5f9; transition: 0.15s; }
                .order-suggestion-item:hover, .order-suggestion-item.selected { background: #f0f4ff; }
                .order-icon { font-size: 18px; }
                .order-item-content { display: flex; flex-direction: column; gap: 2px; }
                .order-id { font-weight: 700; color: #4f46e5; font-size: 12px; }
                .order-name { font-size: 13px; color: #1e293b; font-weight: 500; }
                .order-customer { font-size: 11px; color: #64748b; }
                .order-loading, .order-empty { padding: 20px; text-align: center; color: #94a3b8; font-size: 13px; }
                
                /* Order Tag in Messages */
                .order-tag { display: inline-block; background: linear-gradient(135deg, #e0e7ff 0%, #c7d2fe 100%); color: #4338ca; padding: 2px 8px; border-radius: 4px; font-size: 12px; font-weight: 600; cursor: pointer; transition: 0.2s; text-decoration: none; border: 1px solid #a5b4fc; }
                .order-tag:hover { background: linear-gradient(135deg, #c7d2fe 0%, #a5b4fc 100%); transform: translateY(-1px); box-shadow: 0 2px 4px rgba(79,70,229,0.2); }
                
                /* Chat Image Upload */
                .chat-input-row { display: flex; gap: 8px; align-items: center; width: 100%; }
                .attach-btn { background: #e0e7ff; border: none; width: 36px; height: 36px; border-radius: 50%; cursor: pointer; font-size: 16px; display: flex; align-items: center; justify-content: center; transition: 0.2s; flex-shrink: 0; }
                .attach-btn:hover { background: #c7d2fe; transform: scale(1.05); }
                .image-preview-area { position: relative; padding: 8px; background: #f1f5f9; border-bottom: 1px solid #e2e8f0; display: flex; align-items: center; justify-content: center; max-height: 120px; flex-shrink: 0; margin: -10px -10px 0 -10px; width: calc(100% + 20px); box-sizing: border-box; }
                .image-preview-area img { max-height: 100px; max-width: 100%; border-radius: 8px; object-fit: contain; box-shadow: 0 2px 8px rgba(0,0,0,0.1); }
                .image-preview-cancel { background: #ef4444; color: white; border: none; width: 26px; height: 26px; border-radius: 50%; cursor: pointer; font-size: 14px; display: flex; align-items: center; justify-content: center; transition: 0.2s; box-shadow: 0 2px 4px rgba(0,0,0,0.2); }
                .image-preview-cancel:hover { background: #dc2626; transform: scale(1.1); }
                
                /* Chat Message Images */
                .message-image { max-width: 100%; max-height: 200px; border-radius: 8px; margin-top: 8px; cursor: pointer; transition: 0.2s; }
                .message-image:hover { transform: scale(1.02); box-shadow: 0 4px 12px rgba(0,0,0,0.15); }
                
                /* Image Modal */
                .chat-image-modal { position: fixed; top: 0; left: 0; width: 100%; height: 100%; background: rgba(0,0,0,0.9); z-index: 100010; display: flex; align-items: center; justify-content: center; cursor: pointer; }
                .chat-image-modal img { max-width: 90%; max-height: 90%; object-fit: contain; border-radius: 8px; }
                
                /* Image Preview Buttons */
                .image-preview-buttons { position: absolute; top: 8px; right: 8px; display: flex; gap: 8px; z-index: 100; }
                .image-preview-edit { background: #3b82f6; color: white; border: none; width: 26px; height: 26px; border-radius: 50%; cursor: pointer; font-size: 14px; display: flex; align-items: center; justify-content: center; transition: 0.2s; box-shadow: 0 2px 4px rgba(0,0,0,0.2); }
                .image-preview-edit:hover { background: #2563eb; transform: scale(1.1); }
                
                /* Image Editor Modal */
                .image-editor-modal { position: fixed; top: 0; left: 0; width: 100%; height: 100%; background: rgba(0,0,0,0.95); z-index: 100020; display: none; flex-direction: column; }
                .image-editor-header { display: flex; justify-content: space-between; align-items: center; padding: 10px 15px; background: #1e293b; color: white; }
                .image-editor-title { font-weight: 600; font-size: 14px; }
                .image-editor-close { background: #ef4444; color: white; border: none; padding: 6px 12px; border-radius: 4px; cursor: pointer; font-size: 12px; }
                .image-editor-toolbar { display: flex; gap: 8px; padding: 10px 15px; background: #334155; flex-wrap: wrap; align-items: center; }
                .editor-tool-btn { background: #475569; color: white; border: none; padding: 8px 12px; border-radius: 6px; cursor: pointer; font-size: 12px; display: flex; align-items: center; gap: 4px; transition: 0.2s; }
                .editor-tool-btn:hover { background: #64748b; }
                .editor-tool-btn.active { background: #3b82f6; }
                .editor-tool-separator { width: 1px; height: 24px; background: #64748b; margin: 0 4px; }
                .editor-color-picker { width: 32px; height: 32px; border: 2px solid white; border-radius: 4px; cursor: pointer; }
                .editor-size-slider { width: 80px; accent-color: #3b82f6; }
                .image-editor-canvas-container { flex: 1; display: flex; justify-content: center; align-items: center; overflow: hidden; padding: 10px; }
                #image-editor-canvas { max-width: 100%; max-height: 100%; border: 2px solid #475569; border-radius: 4px; cursor: crosshair; }
                .image-editor-footer { display: flex; justify-content: flex-end; gap: 10px; padding: 10px 15px; background: #1e293b; }
                .editor-save-btn { background: #22c55e; color: white; border: none; padding: 10px 20px; border-radius: 6px; cursor: pointer; font-weight: 600; }
                .editor-save-btn:hover { background: #16a34a; }
                .editor-cancel-btn { background: #64748b; color: white; border: none; padding: 10px 20px; border-radius: 6px; cursor: pointer; }
                
                /* Text input for editor */
                .editor-text-input { background: #1e293b; color: white; border: 1px solid #475569; padding: 6px 10px; border-radius: 4px; font-size: 12px; width: 120px; }

                /* Fresh chat shell */
                .chat-bubble {
                    width: 410px;
                    border-radius: 18px;
                    border: 1px solid rgba(15, 23, 42, 0.08);
                    box-shadow: 0 24px 70px rgba(15, 23, 42, 0.22);
                    overflow: hidden;
                    background: #ffffff;
                }
                .chat-bubble.minimized { height: 54px; }
                .chat-bubble:not(.minimized) { height: 640px; }
                .chat-header {
                    height: 54px;
                    background: #111827;
                    color: #f8fafc;
                    padding: 0 14px;
                }
                .header-title-Area {
                    gap: 8px;
                    min-width: 0;
                    font-size: 14px;
                    letter-spacing: 0;
                }
                #chat-title {
                    display: flex;
                    align-items: center;
                    gap: 8px;
                    min-width: 0;
                    white-space: nowrap;
                    overflow: hidden;
                    text-overflow: ellipsis;
                }
                .chat-title-lock {
                    padding: 3px 7px;
                    border-radius: 999px;
                    background: rgba(255, 255, 255, 0.1);
                    color: #cbd5e1;
                    font-size: 11px;
                    font-weight: 700;
                }
                .chat-title-status {
                    padding: 3px 7px;
                    border-radius: 999px;
                    font-size: 11px;
                    font-weight: 700;
                }
                .chat-title-status.online { background: rgba(34, 197, 94, 0.14); color: #86efac; }
                .chat-title-status.offline { background: rgba(148, 163, 184, 0.14); color: #cbd5e1; }
                .icon-btn {
                    border-radius: 10px;
                    background: rgba(255, 255, 255, 0.1);
                }
                .chat-body { background: #eef2f7; }
                .contacts-header {
                    padding: 14px;
                    background: #ffffff;
                    border-bottom: 1px solid #e5e7eb;
                }
                .contacts-header input {
                    height: 38px;
                    border-radius: 10px;
                    border-color: #d1d5db;
                    background: #f9fafb;
                    box-sizing: border-box;
                }
                .create-group-area {
                    padding: 10px 14px;
                    background: #ffffff;
                    border-bottom: 1px solid #e5e7eb;
                }
                #create-group-btn {
                    border-radius: 10px;
                    border: 1px solid #c7d2fe;
                    border-style: solid;
                    background: #eef2ff;
                    color: #3730a3;
                }
                .contacts-list {
                    padding: 10px;
                    background: #eef2f7;
                }
                .contacts-section-divider {
                    height: 1px;
                    margin: 10px 4px;
                    background: #dbe3ee;
                }
                .contact-item {
                    min-height: 58px;
                    padding: 10px;
                    margin-bottom: 8px;
                    border-radius: 12px;
                    border: 1px solid rgba(148, 163, 184, 0.2);
                    box-shadow: 0 1px 2px rgba(15, 23, 42, 0.05);
                    gap: 10px;
                }
                .contact-item:hover {
                    transform: translateY(-1px);
                    box-shadow: 0 10px 24px rgba(15, 23, 42, 0.1);
                    border-color: #c7d2fe;
                }
                .contact-item.has-unread {
                    border-color: #818cf8;
                    background: #f8faff;
                }
                .contact-item.is-selected {
                    border-color: #4f46e5;
                    background: #eef2ff;
                }
                .contact-avatar {
                    width: 40px;
                    height: 40px;
                    margin-right: 0;
                    border-radius: 12px;
                    background: #e0f2fe;
                    color: #0369a1;
                    position: relative;
                    overflow: visible;
                }
                .group-avatar {
                    background: #fce7f3;
                    color: #be185d;
                }
                .contact-avatar-img {
                    width: 100%;
                    height: 100%;
                    border-radius: 12px;
                    object-fit: cover;
                }
                .contact-info {
                    min-width: 0;
                    flex: 1;
                }
                .contact-name {
                    color: #0f172a;
                    font-size: 14px;
                    white-space: nowrap;
                    overflow: hidden;
                    text-overflow: ellipsis;
                }
                .contact-dept {
                    color: #64748b;
                    font-size: 12px;
                    white-space: nowrap;
                    overflow: hidden;
                    text-overflow: ellipsis;
                }
                .contact-presence {
                    position: absolute;
                    right: -2px;
                    bottom: -2px;
                    width: 11px;
                    height: 11px;
                    border-radius: 999px;
                    border: 2px solid #ffffff;
                    background: #94a3b8;
                }
                .contact-presence.online { background: #22c55e; }
                .contact-presence.offline { background: #cbd5e1; }
                .contact-unread-pill {
                    min-width: 24px;
                    height: 24px;
                    padding: 0 8px;
                    border-radius: 999px;
                    display: inline-flex;
                    align-items: center;
                    justify-content: center;
                    background: #4f46e5;
                    color: white;
                    font-size: 12px;
                    font-weight: 800;
                }
                .contacts-empty {
                    padding: 28px 14px;
                    text-align: center;
                    color: #64748b;
                    font-size: 13px;
                }

                /* 2026 chat overlay rebuild */
                .chat-bubble {
                    right: 24px;
                    bottom: 24px;
                    width: 428px;
                    max-width: calc(100vw - 48px);
                    border-radius: 8px;
                    background: #f6f7f9;
                    border: 1px solid #cfd7e3;
                    box-shadow: 0 28px 80px rgba(9, 20, 35, 0.28);
                    font-family: Inter, 'Segoe UI', Arial, sans-serif;
                }
                .chat-bubble.minimized {
                    height: 58px;
                    width: 330px;
                }
                .chat-bubble:not(.minimized) {
                    height: min(720px, calc(100vh - 48px));
                }
                .chat-header {
                    height: 58px;
                    padding: 0 12px 0 14px;
                    background: linear-gradient(180deg, #162033 0%, #0e1726 100%);
                    border-bottom: 1px solid rgba(255, 255, 255, 0.08);
                    box-sizing: border-box;
                }
                .header-title-Area {
                    gap: 10px;
                    font-size: 13px;
                    font-weight: 800;
                    text-transform: uppercase;
                    letter-spacing: 0;
                }
                #chat-title {
                    gap: 7px;
                }
                #chat-title::before {
                    content: '';
                    width: 9px;
                    height: 9px;
                    border-radius: 999px;
                    background: #3dd6a3;
                    box-shadow: 0 0 0 4px rgba(61, 214, 163, 0.13);
                    flex: 0 0 auto;
                }
                .chat-title-lock,
                .chat-title-status {
                    text-transform: none;
                    letter-spacing: 0;
                    border-radius: 5px;
                    padding: 3px 6px;
                }
                .chat-title-lock {
                    background: rgba(255, 255, 255, 0.09);
                    color: #d5dde9;
                }
                .chat-title-status.online {
                    background: rgba(61, 214, 163, 0.14);
                    color: #8ff0cf;
                }
                .chat-title-status.offline {
                    background: rgba(148, 163, 184, 0.13);
                    color: #c8d1de;
                }
                .chat-header-right {
                    gap: 8px;
                }
                .icon-btn,
                #chat-back-btn,
                #manage-group-btn {
                    width: 32px !important;
                    height: 32px !important;
                    padding: 0 !important;
                    border-radius: 7px !important;
                    background: rgba(255, 255, 255, 0.09) !important;
                    border: 1px solid rgba(255, 255, 255, 0.08) !important;
                    color: #edf2f8 !important;
                    font-size: 0 !important;
                }
                #chat-back-btn::before { content: '<'; font-size: 16px; font-weight: 800; }
                #manage-group-btn::before { content: '...'; font-size: 15px; font-weight: 900; line-height: 1; }
                #contacts-btn::before { content: 'U'; font-size: 13px; font-weight: 900; }
                .icon-btn:hover,
                #chat-back-btn:hover,
                #manage-group-btn:hover {
                    background: rgba(255, 255, 255, 0.16) !important;
                }
                .toggle-icon {
                    width: 32px;
                    height: 32px;
                    padding: 0;
                    border-radius: 7px;
                    display: inline-flex;
                    align-items: center;
                    justify-content: center;
                    background: #ffffff;
                    color: #101827;
                    font-size: 0;
                }
                .toggle-icon::before {
                    content: '-';
                    font-size: 20px;
                    line-height: 1;
                    font-weight: 900;
                }
                .chat-bubble.minimized .toggle-icon::before {
                    content: '+';
                    font-size: 18px;
                }
                .unread-badge {
                    min-width: 22px;
                    height: 22px;
                    border-radius: 6px;
                    background: #ff4d5f;
                    color: #fff;
                    box-shadow: 0 0 0 3px rgba(255, 77, 95, 0.18);
                }
                .chat-body {
                    background: #f3f6fa;
                }
                .view-panel {
                    background: #f3f6fa;
                }
                .contacts-header {
                    padding: 12px 12px 8px;
                    background: #ffffff;
                    border-bottom: 0;
                }
                .contacts-header input {
                    height: 42px;
                    border: 1px solid #d7dee8;
                    border-radius: 7px;
                    background: #f5f7fa;
                    color: #172033;
                    font-size: 13px;
                    font-weight: 600;
                    padding: 0 13px;
                }
                .contacts-header input:focus {
                    background: #ffffff;
                    border-color: #5e78a6;
                    box-shadow: 0 0 0 3px rgba(94, 120, 166, 0.12);
                }
                .create-group-area {
                    padding: 0 12px 10px;
                    background: #ffffff;
                    border-bottom: 1px solid #dce3ed;
                }
                #create-group-btn {
                    height: 36px;
                    border-radius: 7px;
                    border: 1px solid #bac7d8;
                    background: #ffffff;
                    color: #26364f;
                    font-size: 12px;
                    font-weight: 800;
                    text-transform: uppercase;
                    letter-spacing: 0;
                }
                #create-group-btn:hover {
                    background: #edf3fb;
                    border-color: #7f95b7;
                }
                #group-creation-panel {
                    margin-top: 10px;
                    padding: 10px;
                    border-radius: 7px;
                    background: #f5f7fa;
                    border: 1px solid #d8e0eb;
                }
                #new-group-name {
                    height: 36px;
                    border-radius: 6px;
                    border: 1px solid #cbd5e1;
                    padding: 0 10px;
                    box-sizing: border-box;
                }
                #group-creation-actions button {
                    height: 32px;
                    border-radius: 6px;
                    font-size: 12px;
                    font-weight: 800;
                }
                .confirm-btn {
                    background: #147d64;
                }
                .cancel-btn {
                    background: #6b7280;
                }
                .group-select-hint {
                    color: #64748b;
                    font-weight: 600;
                }
                .contacts-list {
                    padding: 10px 10px 12px;
                    background: #f3f6fa;
                }
                .groups-list {
                    flex: 0 0 auto;
                    max-height: 230px;
                    overflow-y: auto;
                    padding: 10px 10px 2px;
                    background: #f3f6fa;
                    border-bottom: 1px solid #dce3ed;
                }
                .contacts-section-title {
                    margin: 3px 2px 8px;
                    color: #66758b;
                    font-size: 11px;
                    font-weight: 900;
                    text-transform: uppercase;
                    letter-spacing: 0;
                }
                .groups-empty {
                    margin-bottom: 8px;
                    padding: 10px 11px;
                    border: 1px dashed #cbd5e1;
                    border-radius: 7px;
                    background: #ffffff;
                    color: #7a889c;
                    font-size: 12px;
                    font-weight: 700;
                }
                .groups-list + .contacts-list {
                    padding-top: 10px;
                }
                .contacts-section-divider {
                    height: 18px;
                    margin: 0;
                    background: transparent;
                    position: relative;
                }
                .contacts-section-divider::after {
                    content: '';
                    position: absolute;
                    left: 10px;
                    right: 10px;
                    top: 50%;
                    height: 1px;
                    background: #dce3ed;
                }
                .contact-item {
                    min-height: 66px;
                    padding: 10px 11px;
                    margin-bottom: 8px;
                    border-radius: 7px;
                    border: 1px solid #dce3ed;
                    background: #ffffff;
                    box-shadow: none;
                    gap: 10px;
                }
                .contact-item:hover {
                    transform: none;
                    border-color: #aab9cd;
                    background: #fbfdff;
                    box-shadow: 0 10px 24px rgba(20, 34, 55, 0.08);
                }
                .contact-item.has-unread {
                    border-color: #2f6fed;
                    background: linear-gradient(90deg, #eef5ff 0%, #ffffff 62%);
                }
                .contact-item.has-unread::before {
                    content: '';
                    position: absolute;
                    left: 0;
                    top: 10px;
                    bottom: 10px;
                    width: 3px;
                    border-radius: 0 3px 3px 0;
                    background: #2f6fed;
                }
                .contact-item.is-selected {
                    border-color: #147d64;
                    background: #eefbf6;
                }
                .contact-avatar {
                    width: 42px;
                    height: 42px;
                    border-radius: 9px;
                    background: #e7edf5;
                    color: #26364f;
                    font-size: 15px;
                    font-weight: 900;
                }
                .group-avatar {
                    background: #26364f;
                    color: #ffffff;
                }
                .contact-avatar-img {
                    border-radius: 9px;
                }
                .contact-name {
                    color: #111827;
                    font-size: 14px;
                    font-weight: 850;
                }
                .contact-dept {
                    margin-top: 3px;
                    color: #66758b;
                    font-size: 12px;
                    font-weight: 600;
                }
                .contact-presence {
                    width: 12px;
                    height: 12px;
                    right: -3px;
                    bottom: -3px;
                    border: 2px solid #fff;
                    background: #a8b3c1;
                }
                .contact-presence.online {
                    background: #20b486;
                }
                .contact-unread-pill {
                    min-width: 26px;
                    height: 26px;
                    border-radius: 7px;
                    background: #2f6fed;
                    font-size: 12px;
                    box-shadow: 0 6px 14px rgba(47, 111, 237, 0.24);
                }
                .user-checkbox.visible {
                    width: 18px;
                    height: 18px;
                    accent-color: #147d64;
                }
                .chat-messages {
                    padding: 14px 14px 16px;
                    gap: 10px;
                    background:
                        linear-gradient(#edf2f7 1px, transparent 1px),
                        linear-gradient(90deg, #edf2f7 1px, transparent 1px),
                        #f7f9fc;
                    background-size: 22px 22px;
                }
                .message {
                    max-width: 82%;
                    border-radius: 8px;
                    padding: 9px 11px;
                    font-size: 13px;
                    line-height: 1.42;
                    box-shadow: 0 1px 2px rgba(15, 23, 42, 0.08);
                }
                .message-self {
                    background: #235ccf;
                    color: #ffffff;
                    border: 1px solid #1d4fb3;
                    border-bottom-right-radius: 3px;
                }
                .message-others {
                    background: #ffffff;
                    color: #172033;
                    border: 1px solid #dce3ed;
                    border-bottom-left-radius: 3px;
                }
                .message-info {
                    font-size: 10px;
                    font-weight: 800;
                    letter-spacing: 0;
                }
                .message-quote {
                    border-radius: 5px;
                    background: rgba(15, 23, 42, 0.06);
                    border-left-color: #5e78a6;
                }
                .message-self .message-quote {
                    background: rgba(255, 255, 255, 0.12);
                    border-left-color: rgba(255, 255, 255, 0.55);
                }
                .chat-footer {
                    padding: 10px;
                    background: #ffffff;
                    border-top: 1px solid #dce3ed;
                }
                .chat-input-row {
                    gap: 8px;
                }
                .chat-footer input {
                    height: 40px;
                    border-radius: 7px;
                    border: 1px solid #cbd5e1;
                    background: #f8fafc;
                    font-size: 13px;
                    padding: 0 12px;
                }
                .chat-footer input:focus {
                    border-color: #5e78a6;
                    box-shadow: 0 0 0 3px rgba(94, 120, 166, 0.12);
                    background: #ffffff;
                }
                .chat-footer button,
                .attach-btn {
                    height: 40px;
                    border-radius: 7px;
                    background: #172033;
                    color: #ffffff;
                    font-size: 12px;
                    font-weight: 800;
                    padding: 0 14px;
                }
                .attach-btn {
                    width: 40px;
                    padding: 0;
                    background: #e9eef5;
                    color: #26364f;
                }
                .chat-footer button:hover {
                    background: #26364f;
                }
                .attach-btn:hover {
                    background: #dce6f2;
                    transform: none;
                }
                .mention-suggestions,
                .order-suggestions {
                    border-radius: 8px;
                    border-color: #cbd5e1;
                    box-shadow: 0 -14px 34px rgba(20, 34, 55, 0.16);
                }
                .message .reply-btn {
                    position: static;
                    transform: none;
                    width: auto;
                    min-width: 86px;
                    height: 30px;
                    margin-top: 8px;
                    padding: 0 10px;
                    border-radius: 6px;
                    border: 1px solid rgba(94, 120, 166, 0.24);
                    background: rgba(255, 255, 255, 0.72);
                    color: #26364f;
                    opacity: 1;
                    pointer-events: auto;
                    font-size: 12px;
                    font-weight: 800;
                    box-shadow: none;
                }
                .message-self .reply-btn {
                    color: #ffffff;
                    background: rgba(255, 255, 255, 0.14);
                    border-color: rgba(255, 255, 255, 0.24);
                }
                .message .reply-btn:hover {
                    background: #ffffff;
                    color: #172033;
                }
                .message-self .reply-btn:hover {
                    background: rgba(255, 255, 255, 0.24);
                    color: #ffffff;
                }
            </style>
        `;
            document.head.insertAdjacentHTML('beforeend', styles);
        }

        // --- NAVIGATION Logic ---

        toggle() {
            const bubble = document.getElementById('chat-bubble');
            if (!bubble) return;

            const wasMinimized = bubble.classList.contains('minimized');
            bubble.classList.toggle('minimized');
            localStorage.setItem('chat_isOpen', wasMinimized ? 'true' : 'false');

            if (!wasMinimized || !this.activeRoom) return;

            if (this.activeRoom.startsWith('private_') || this.activeRoom.startsWith('group_')) {
                const input = document.getElementById('chat-input');
                if (input) input.focus();
                if (this.needsScrollToUnread) {
                    setTimeout(() => this.scrollToLastRead(), 150);
                    this.needsScrollToUnread = false;
                }
                this.markMessagesAsReadButKeepDivider();
            }
        }

        toggleUserList() {
            this.showContacts();
        }

        showContacts() {
            this.currentView = 'contacts';
            this.activeRoom = null;
            this.activeTargetName = null;
            this.activeGroupId = null;
            if (!this.isManagingGroup) {
                this.isCreatingGroup = false;
            }
            document.getElementById('view-contacts').style.display = 'flex';
            document.getElementById('view-chat').style.display = 'none';
            document.getElementById('chat-title').textContent = 'Kontakty';
            document.getElementById('chat-back-btn').style.display = 'none';
            const manageBtn = document.getElementById('manage-group-btn');
            if (manageBtn) manageBtn.style.display = 'none';
            this.syncGroupPanelState();

            localStorage.setItem('chat_currentView', 'contacts');
            localStorage.removeItem('chat_activeRoom');
            this.renderContacts();
        }

        updateChatHeaderStatus() {
            const titleEl = document.getElementById('chat-title');
            if (!titleEl) return;

            const manageBtn = document.getElementById('manage-group-btn');

            if (this.activeRoom && this.activeRoom.startsWith('private_')) {
                const target = this.activeTargetName;
                const isOnline = this.onlineUsers && this.onlineUsers.includes(target);
                const statusText = isOnline
                    ? '<span class="chat-title-status online">Online</span>'
                    : '<span class="chat-title-status offline">Offline</span>';
                titleEl.innerHTML = `<span class="chat-title-lock">Prywatnie</span><span>${this.escapeHtml(target)}</span>${statusText}`;
                if (manageBtn) manageBtn.style.display = 'none';
            } else if (this.activeRoom && this.activeRoom.startsWith('group_')) {
                const group = this.groups[this.activeGroupId];
                const groupName = group ? group.name : 'Grupa';
                const onlineMembers = group
                    ? group.members.filter((m) => this.onlineUsers.includes(m)).length
                    : 0;
                titleEl.innerHTML = `<span class="chat-title-lock">Grupa</span><span>${this.escapeHtml(groupName)}</span><span class="chat-title-status online">${onlineMembers}/${group ? group.members.length : 0} online</span>`;
                if (manageBtn) manageBtn.style.display = 'inline-flex';
            } else {
                titleEl.textContent = 'Kontakty';
                if (manageBtn) manageBtn.style.display = 'none';
            }
        }

        switchToPrivate(nickname) {
            if (this.isCreatingGroup) return;
            console.log(`[Client] Switching to Private: ${nickname}`);

            this.currentView = 'chat';
            this.activeRoom = `private_${nickname}`;
            this.activeTargetName = nickname;
            this.activeGroupId = null;

            this.saveChatState();

            document.getElementById('view-contacts').style.display = 'none';
            document.getElementById('view-chat').style.display = 'flex';

            this.updateChatHeaderStatus();
            document.getElementById('chat-back-btn').style.display = 'inline-block';
            this.requestPrivateHistory(nickname);
        }

        switchToGroup(groupId) {
            if (this.isCreatingGroup) return;

            const group = this.groups[groupId];
            if (!group) return;

            this.currentView = 'chat';
            this.activeRoom = `group_${groupId}`;
            this.activeGroupId = groupId;
            this.activeTargetName = null;

            this.saveChatState();

            document.getElementById('view-contacts').style.display = 'none';
            document.getElementById('view-chat').style.display = 'flex';

            this.updateChatHeaderStatus();
            document.getElementById('chat-back-btn').style.display = 'inline-block';
            this.requestGroupHistory(groupId);
        }

        requestPrivateHistory(targetNick) {
            const container = document.getElementById('chat-messages');
            container.innerHTML = '<div style="text-align:center;padding:20px;color:#94a3b8">Pobieranie historii...</div>';
            this.socket.emit('get_private_history', { targetNick });
        }

        requestGroupHistory(groupId) {
            const container = document.getElementById('chat-messages');
            container.innerHTML = '<div style="text-align:center;padding:20px;color:#94a3b8">Pobieranie wiadomości grupowych...</div>';
            this.socket.emit('get_group_history', { groupId });
        }

        renderHistory(history, lastRead) {
            const container = document.getElementById('chat-messages');
            if (!container) return;

            // Clear existing messages to prevent duplication/mixing
            container.innerHTML = '';

            const sorted = [...history].sort((a, b) => a.timestamp - b.timestamp);
            let dividerInserted = false;

            sorted.forEach((msg) => {
                if (!dividerInserted && msg.timestamp > lastRead && msg.user !== this.currentUser) {
                    this.insertUnreadDivider();
                    dividerInserted = true;
                }
                this.displayMessage(msg);
            });

            container.scrollTop = container.scrollHeight;
        }

        // --- GROUP CREATION LOGIC ---

        toggleGroupCreationMode() {
            this.isCreatingGroup = !this.isCreatingGroup;
            this.isManagingGroup = false;
            this.managedGroupId = null;
            this.selectedGroupMembers.clear();
            this.syncGroupPanelState();
            this.renderContacts();
        }

        syncGroupPanelState() {
            const panel = document.getElementById('group-creation-panel');
            const createBtn = document.getElementById('create-group-btn');
            const actionConfirm = document.getElementById('group-action-confirm');
            const nameInput = document.getElementById('new-group-name');
            const hintText = document.getElementById('group-select-hint-text');

            if (!panel || !createBtn || !actionConfirm || !nameInput || !hintText) return;

            if (this.isCreatingGroup || this.isManagingGroup) {
                panel.style.display = 'block';
                createBtn.style.display = 'none';
                actionConfirm.innerText = this.isManagingGroup ? 'Zapisz' : 'Utwórz';
                if (!this.isManagingGroup) {
                    nameInput.value = '';
                    hintText.innerText = 'Wybierz osoby z listy ponizej:';
                }
                nameInput.disabled = false;
            } else {
                panel.style.display = 'none';
                createBtn.style.display = 'block';
                nameInput.value = '';
            }
        }

        toggleGroupManagementMode() {
            if (!this.activeGroupId || !this.groups[this.activeGroupId]) return;
            const group = this.groups[this.activeGroupId];

            this.isManagingGroup = !this.isManagingGroup;
            this.isCreatingGroup = false;

            const panel = document.getElementById('group-creation-panel');
            const createBtn = document.getElementById('create-group-btn');
            const actionConfirm = document.getElementById('group-action-confirm');
            const nameInput = document.getElementById('new-group-name');
            const hintText = document.getElementById('group-select-hint-text');

            if (this.isManagingGroup) {
                this.managedGroupId = this.activeGroupId;
                this.selectedGroupMembers = new Set(group.members);
                // Remove self from selection set for UI (it's auto-added on server or usually kept)
                this.selectedGroupMembers.delete(this.currentUser);

                this.showContacts(); // Switch to contacts view to see the list

                panel.style.display = 'block';
                createBtn.style.display = 'none';
                actionConfirm.innerText = '✓ Zapisz';
                nameInput.value = group.name;
                nameInput.disabled = false;
                hintText.innerText = 'Dodaj lub usuń osoby z listy:';
            } else {
                panel.style.display = 'none';
                createBtn.style.display = 'block';
                this.switchToGroup(this.activeGroupId);
            }
            this.renderContacts();
        }

        confirmGroupAction() {
            if (this.isManagingGroup) {
                this.confirmUpdateGroup();
            } else {
                this.confirmCreateGroup();
            }
        }

        confirmCreateGroup() {
            const name = document.getElementById('new-group-name').value.trim();
            if (!name) {
                alert('Podaj nazwę grupy!');
                return;
            }

            const members = Array.from(this.selectedGroupMembers);
            if (members.length < 1) {
                alert('Wybierz co najmniej jedną osobę.');
                return;
            }

            this.socket.emit('create_group', {
                name,
                members,
            });

            this.toggleGroupCreationMode();
        }

        cancelGroupAction() {
            if (this.isManagingGroup) {
                this.toggleGroupManagementMode();
            } else {
                this.toggleGroupCreationMode();
            }
        }

        confirmUpdateGroup() {
            const name = document.getElementById('new-group-name').value.trim();
            if (!name) {
                alert('Podaj nazwę grupy!');
                return;
            }

            const members = Array.from(this.selectedGroupMembers);
            members.push(this.currentUser); // Ensure self is always in

            this.socket.emit('update_group', {
                groupId: this.managedGroupId,
                name: name,
                members: members,
            });

            this.toggleGroupManagementMode();
        }

        toggleMemberSelection(nick, el) {
            if (this.selectedGroupMembers.has(nick)) {
                this.selectedGroupMembers.delete(nick);
                el.style.borderColor = 'transparent';
                el.style.backgroundColor = 'white';
            } else {
                this.selectedGroupMembers.add(nick);
                el.style.borderColor = '#4f46e5';
                el.style.backgroundColor = '#e0e7ff';
            }
        }

        scheduleRenderContacts() {
            if (document.getElementById('view-contacts').style.display === 'none') return;
            if (this._renderTimeout) return; // Wait for current tick
            this._renderTimeout = setTimeout(() => {
                this.renderContacts();
                this._renderTimeout = null;
            }, 100);
        }

        renderContacts() {
            const list = document.getElementById('contacts-list');
            const groupsList = document.getElementById('groups-list');
            if (!list) return;
            list.innerHTML = '';
            if (groupsList) groupsList.innerHTML = '';

            if (groupsList && !this.isCreatingGroup && !this.isManagingGroup) {
                const groups = Object.values(this.groups).sort((a, b) => {
                    const unreadDiff = (this.groupUnreadCounts[b.id] || 0) - (this.groupUnreadCounts[a.id] || 0);
                    if (unreadDiff !== 0) return unreadDiff;
                    return a.name.localeCompare(b.name);
                });

                groupsList.style.display = 'block';

                const title = document.createElement('div');
                title.className = 'contacts-section-title';
                title.textContent = 'Grupy';
                groupsList.appendChild(title);

                if (groups.length === 0) {
                    const empty = document.createElement('div');
                    empty.className = 'groups-empty';
                    empty.textContent = 'Brak grup';
                    groupsList.appendChild(empty);
                }

                groups.forEach((group) => {
                    const unreadCount = this.groupUnreadCounts[group.id] || 0;
                    const el = document.createElement('div');
                    el.className = `contact-item contact-group-item ${unreadCount > 0 ? 'has-unread' : ''}`;
                    el.innerHTML = `
                        <div class="contact-avatar group-avatar">G</div>
                        <div class="contact-info">
                            <div class="contact-name">${this.escapeHtml(group.name)}</div>
                            <div class="contact-dept">Grupa (${group.members.length} osob)</div>
                        </div>
                        ${unreadCount > 0 ? `<span class="contact-unread-pill">${unreadCount}</span>` : ''}
                    `;
                    el.onclick = () => this.switchToGroup(group.id);
                    groupsList.appendChild(el);
                });
            } else if (groupsList) {
                groupsList.style.display = 'none';
            }

            const contactsMap = new Map();

            this.allUsers.forEach((u) => {
                if (u.nick === this.currentUser) return;
                contactsMap.set(u.nick, {
                    nick: u.nick,
                    dept: u.dept || 'Ogólny',
                    avatar: u.avatar || null,
                });
            });

            if (this.onlineUsers && this.onlineUsers.length > 0) {
                this.onlineUsers.forEach((identity) => {
                    if (identity === this.currentUser) return;
                    if (!contactsMap.has(identity)) {
                        contactsMap.set(identity, {
                            nick: identity,
                            dept: 'Uzytkownik',
                            avatar: null,
                        });
                    }
                });
            }

            const contacts = Array.from(contactsMap.values()).sort((a, b) => {
                const unreadDiff = (this.privateUnreadCounts[b.nick] || 0) - (this.privateUnreadCounts[a.nick] || 0);
                if (unreadDiff !== 0) return unreadDiff;

                const onlineDiff = Number(this.onlineUsers.includes(b.nick)) - Number(this.onlineUsers.includes(a.nick));
                if (onlineDiff !== 0) return onlineDiff;

                return a.nick.localeCompare(b.nick);
            });

            if (contacts.length === 0) {
                list.innerHTML += '<div class="contacts-empty">Brak dostepnych uzytkownikow</div>';
                return;
            }

            const contactsTitle = document.createElement('div');
            contactsTitle.className = 'contacts-section-title';
            contactsTitle.textContent = this.isCreatingGroup || this.isManagingGroup ? 'Kontakty' : 'Kontakty';
            list.appendChild(contactsTitle);

            contacts.forEach((user) => {
                const unreadCount = this.privateUnreadCounts[user.nick] || 0;
                const hasUnread = unreadCount > 0;
                const isOnline = this.onlineUsers.includes(user.nick);
                const el = document.createElement('div');
                el.className = `contact-item ${hasUnread ? 'has-unread' : ''}`;

                let checkboxHtml = '';
                if (this.isCreatingGroup || this.isManagingGroup) {
                    checkboxHtml = `<input type="checkbox" class="user-checkbox visible" ${this.selectedGroupMembers.has(user.nick) ? 'checked' : ''} disabled>`;
                }

                const avatarHtml = user.avatar
                    ? `<img src="${user.avatar}" alt="" class="contact-avatar-img">`
                    : this.escapeHtml(user.nick.charAt(0).toUpperCase());

                el.innerHTML = `
                    ${checkboxHtml}
                    <div class="contact-avatar">
                        ${avatarHtml}
                        <span class="contact-presence ${isOnline ? 'online' : 'offline'}"></span>
                    </div>
                    <div class="contact-info">
                        <div class="contact-name">${this.escapeHtml(user.nick)}</div>
                        <div class="contact-dept">${this.escapeHtml(user.dept)}${isOnline ? ' / Online' : ''}</div>
                    </div>
                    ${hasUnread ? `<span class="contact-unread-pill">${unreadCount}</span>` : ''}
                `;

                if (this.isCreatingGroup || this.isManagingGroup) {
                    el.onclick = () => this.toggleMemberSelection(user.nick, el);
                    if (this.selectedGroupMembers.has(user.nick)) {
                        el.classList.add('is-selected');
                    }
                } else {
                    el.onclick = () => this.switchToPrivate(user.nick);
                }

                list.appendChild(el);
            });
        }

        filterContacts() {
            const query = document.getElementById('contacts-search').value.toLowerCase();
            const items = document.querySelectorAll('.contact-item'); // This filters both groups and users if needed
            items.forEach((item) => {
                const nameEl = item.querySelector('.contact-name');
                if (nameEl && nameEl.textContent.toLowerCase().includes(query)) {
                    item.style.display = 'flex';
                } else {
                    item.style.display = 'none';
                }
            });
        }

        // --- MESSAGING ---

        displayMessage(data) {
            // STRICT SECURITY CHECK

            if (
                data.groupId &&
                this.activeRoom !== `group_${data.groupId}`
            ) {
                console.warn('[Client] Blocked group msg in wrong room', data);
                return;
            }

            if (
                data.target &&
                this.activeRoom !== `private_${data.target}` &&
                this.activeRoom !== `private_${data.sender}`
            ) {
                return; // Silently ignore private msgs for other rooms (notifications handle them)
            }

            const container = document.getElementById('chat-messages');
            if (!container) return;

            const domId = `msg-${data.timestamp}-${data.user.replace(/\s/g, '')}`;
            if (document.getElementById(domId)) return;

            const isSelf = data.user === this.currentUser;
            const msgDiv = document.createElement('div');
            msgDiv.id = domId;
            msgDiv.className = `message ${isSelf ? 'message-self' : 'message-others'}`;
            msgDiv.dataset.messageId = this.generateMessageId(data);
            msgDiv.dataset.timestamp = data.timestamp;
            msgDiv.dataset.author = data.user;

            let quoteHtml = '';
            if (data.replyTo) {
                quoteHtml = `<div class="message-quote" onclick="window.globalChat.scrollToMessage('${data.replyTo.timestamp}')">
                <b>${data.replyTo.user}:</b> ${this.escapeHtml(data.replyTo.text.substring(0, 50))}${data.replyTo.text.length > 50 ? '...' : ''}
            </div>`;
            }

            let textContent = this.escapeHtml(data.text);

            // Style @ mentions
            if (data.text.includes('@')) {
                textContent = textContent.replace(
                    /@(\w+)/g,
                    '<span style="color:#6366f1;font-weight:bold;">@$1</span>',
                );
            }

            // Style and make # order tags clickable
            // Format: #[department:type:orderId]
            textContent = textContent.replace(
                /#\[([a-z]+):([a-z]+):([^\]]+)\]/g,
                (match, dept, type, orderId) => {
                    const deptNames = { progi: 'Progi' };
                    const typeNames = { hurt: 'Hurt', braki: 'Braki' };
                    const label = `${deptNames[dept] || dept} ${typeNames[type] || type}: ${orderId}`;
                    return `<span class="order-tag" onclick="window.globalChat.navigateToOrder('${dept}', '${type}', '${orderId}')" title="Kliknij aby przejść do zamówienia">📦 ${label}</span>`;
                },
            );

            // Render image if present
            let imageHtml = '';
            if (data.imageUrl) {
                const serverUrl = window.CONFIG.API_URL;
                const fullImageUrl = data.imageUrl.startsWith('http')
                    ? data.imageUrl
                    : `${serverUrl}${data.imageUrl}`;
                imageHtml = `<img class="message-image" src="${fullImageUrl}" alt="Załącznik" onclick="window.globalChat.openImageModal('${fullImageUrl}')">`;
            }

            const userObj = this.allUsers.find((u) => u.nick === data.user);
            const avatarHtml =
                userObj && userObj.avatar
                    ? `<img src="${userObj.avatar}" style="width:32px; height:32px; border-radius:50%; object-fit:cover; margin-right:8px; flex-shrink:0;">`
                    : `<div style="width:32px; height:32px; border-radius:50%; background:#e0e7ff; color:#4f46e5; display:flex; align-items:center; justify-content:center; font-weight:bold; margin-right:8px; flex-shrink:0; font-size:12px;">${(data.user || '?').charAt(0).toUpperCase()}</div>`;

            msgDiv.innerHTML = `
            ${quoteHtml}
            <div style="display:flex; align-items:center; margin-bottom:4px;">
                ${avatarHtml}
                <span class="message-info" style="margin-bottom:0;">${isSelf ? 'Ty' : data.user}</span>
            </div>
            <div class="message-text">${textContent}</div>
            ${imageHtml}
            <button class="reply-btn" type="button">Odpowiedz</button>
        `;

            const replyButton = msgDiv.querySelector('.reply-btn');
            if (replyButton) {
                replyButton.removeAttribute('onclick');
                replyButton.textContent = 'Odpowiedz';
                replyButton.addEventListener('click', (event) => {
                    event.stopPropagation();
                    this.startReply(domId, data.user, data.text || '');
                });
            }

            msgDiv.addEventListener('dblclick', () => {
                this.startReply(domId, data.user, data.text || '');
            });

            container.appendChild(msgDiv);
            container.scrollTop = container.scrollHeight;
        }

        startReply(domId, user, text) {
            this.replyingTo = { id: domId, user: user, text: text };
            const banner = document.getElementById('reply-banner');
            if (banner) {
                banner.style.display = 'flex';
                document.getElementById('reply-to-user').textContent = user;
                document.getElementById('reply-text-preview').textContent = text;
            }
            const input = document.getElementById('chat-input');
            if (input) input.focus();
        }

        cancelReply() {
            this.replyingTo = null;
            const banner = document.getElementById('reply-banner');
            if (banner) banner.style.display = 'none';
        }

        scrollToMessage(timestamp) {
            const container = document.getElementById('chat-messages');
            const messages = container.querySelectorAll('.message');
            for (let msg of messages) {
                if (msg.dataset.timestamp == timestamp) {
                    msg.scrollIntoView({ behavior: 'smooth', block: 'center' });
                    msg.style.transition = 'background 0.5s';
                    const originalBg = msg.style.background;
                    msg.style.background = '#e0e7ff';
                    setTimeout(() => {
                        msg.style.background = originalBg;
                    }, 1000);
                    return;
                }
            }
            console.warn('Wiadomość źródłowa nie znaleziona.');
        }

        async send() {
            const input = document.getElementById('chat-input');
            const text = input.value.trim();

            // Require either text or pending image
            if (!text && !this.pendingImage) return;

            const messageData = {
                user: this.currentUser,
                dept: this.currentDept,
                text: text,
                timestamp: Date.now(),
            };

            // Handle pending image upload
            if (this.pendingImage) {
                const imageUrl = await this.uploadImage(this.pendingImage.file);
                if (imageUrl) {
                    messageData.imageUrl = imageUrl;
                }
                this.cancelImageUpload();
            }

            if (this.replyingTo) {
                messageData.replyTo = {
                    user: this.replyingTo.user,
                    text: this.replyingTo.text,
                    timestamp: this.replyingTo.id.split('-')[1],
                };
            }

            if (this.activeRoom && this.activeRoom.startsWith('private_')) {
                messageData.targetNick = this.activeTargetName;
                this.socket.emit('private_message', messageData);
            } else if (this.activeRoom && this.activeRoom.startsWith('group_')) {
                messageData.groupId = this.activeGroupId;
                this.socket.emit('group_message', messageData);
            } else {
                return;
            }

            input.value = '';
            this.cancelReply();
            this.removeDivider();
        }

        generateMessageId(msg) {
            return `${msg.user}_${msg.timestamp}`;
        }

        scrollToLastRead() {
            const divider = document.getElementById('unread-divider');
            const container = document.getElementById('chat-messages');
            if (divider && container)
                divider.scrollIntoView({ behavior: 'smooth', block: 'start' });
            else if (container) container.scrollTop = container.scrollHeight;
        }

        insertUnreadDivider() {
            const container = document.getElementById('chat-messages');
            if (!container || document.getElementById('unread-divider')) return;
            const divider = document.createElement('div');
            divider.id = 'unread-divider';
            divider.className = 'unread-divider';
            divider.innerHTML = `<span>Nowe wiadomości</span>`;
            container.appendChild(divider);
        }

        escapeHtml(text) {
            const div = document.createElement('div');
            div.textContent = text;
            return div.innerHTML;
        }

        checkMentions(data) {
            if (data.user !== this.currentUser && data.text.includes('@' + this.currentUser)) {
                this.showMentionAlert(data);
            }
        }

        showMentionAlert(data) {
            const modal = document.getElementById('mention-alert-modal');
            const fromEl = document.getElementById('mention-from');
            const textEl = document.getElementById('mention-text');
            if (modal && fromEl && textEl) {
                fromEl.innerText = `${data.user} (${data.dept})`;
                textEl.innerText = data.text;
                modal.style.display = 'flex';
            }
        }

        closeMentionModal() {
            const modal = document.getElementById('mention-alert-modal');
            if (modal) modal.style.display = 'none';
            this.openChat();
        }

        handleInput(e) {
            const input = e.target;
            const text = input.value;
            const cursorPosition = input.selectionStart;
            const left = text.slice(0, cursorPosition);

            // Check for @ mentions
            const mentionMatch = left.match(/@(\w*)$/);
            if (mentionMatch) {
                this.hideOrderSuggestions();
                this.showSuggestions(mentionMatch[1].toLowerCase());
                return;
            }

            // Check for # order tags
            const orderMatch = left.match(/#$/);
            if (orderMatch) {
                this.hideSuggestions();
                this.showOrderSuggestions('department');
                return;
            }

            this.hideSuggestions();
            this.hideOrderSuggestions();
        }

        showSuggestions(query) {
            const suggestionsBox = document.getElementById('mention-suggestions');
            if (!suggestionsBox) return;

            let pool = this.allUsers;
            if (this.activeRoom.startsWith('group_')) {
                const groupId = this.activeRoom.split('_')[1];
                const group = this.groups[groupId];
                if (group) {
                    // Filter pool to only include group members
                    const memberNames = new Set(group.members || []);

                    // Build pool from group members directly to ensure all are included
                    const groupPool = [];

                    // Create map from allUsers for enrichment
                    const usersMap = new Map();
                    this.allUsers.forEach((u) => usersMap.set(u.nick, u));

                    memberNames.forEach((nick) => {
                        if (usersMap.has(nick)) {
                            groupPool.push(usersMap.get(nick));
                        } else {
                            // Fallback for new members not in allUsers yet
                            groupPool.push({
                                nick: nick,
                                dept: 'Użytkownik',
                                });
                        }
                    });

                    pool = groupPool;
                }
            }

            const matches = pool.filter((u) => u.nick && u.nick.toLowerCase().startsWith(query));

            if (matches.length === 0) {
                this.hideSuggestions();
                return;
            }
            suggestionsBox.innerHTML = '';
            matches.forEach((user, index) => {
                const div = document.createElement('div');
                div.className = 'suggestion-item';
                if (index === 0) div.classList.add('selected');
                div.innerHTML = `<span style="font-weight:bold">${user.nick}</span><span style="font-size:11px;color:#888">${user.dept}</span>`;
                div.onclick = () => this.selectMention(user.nick);
                suggestionsBox.appendChild(div);
            });
            suggestionsBox.style.display = 'block';
        }

        hideSuggestions() {
            const box = document.getElementById('mention-suggestions');
            if (box) box.style.display = 'none';
        }

        selectMention(nick) {
            const input = document.getElementById('chat-input');
            const text = input.value;
            const cursorPosition = input.selectionStart;
            const left = text.slice(0, cursorPosition).replace(/@\w*$/, `@${nick} `);
            input.value = left + text.slice(cursorPosition);
            input.focus();
            this.hideSuggestions();
        }

        handleKeyDown(e) {
            // Handle mention suggestions
            const mentionBox = document.getElementById('mention-suggestions');
            if (mentionBox && mentionBox.style.display !== 'none') {
                const items = mentionBox.querySelectorAll('.suggestion-item');
                let selectedIndex = Array.from(items).findIndex((item) =>
                    item.classList.contains('selected'),
                );
                if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                    e.preventDefault();
                    items[selectedIndex].classList.remove('selected');
                    selectedIndex =
                        e.key === 'ArrowDown'
                            ? (selectedIndex + 1) % items.length
                            : (selectedIndex - 1 + items.length) % items.length;
                    items[selectedIndex].classList.add('selected');
                    items[selectedIndex].scrollIntoView({ block: 'nearest' });
                } else if (e.key === 'Enter') {
                    e.preventDefault();
                    const nick = items[selectedIndex].querySelector('span').innerText;
                    this.selectMention(nick);
                } else if (e.key === 'Escape') {
                    this.hideSuggestions();
                }
                return;
            }

            // Handle order suggestions
            const orderBox = document.getElementById('order-suggestions');
            if (orderBox && orderBox.style.display !== 'none') {
                const items = orderBox.querySelectorAll('.order-suggestion-item');
                let selectedIndex = Array.from(items).findIndex((item) =>
                    item.classList.contains('selected'),
                );
                if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                    e.preventDefault();
                    if (items.length > 0) {
                        items[selectedIndex >= 0 ? selectedIndex : 0].classList.remove('selected');
                        selectedIndex =
                            e.key === 'ArrowDown'
                                ? (selectedIndex + 1) % items.length
                                : (selectedIndex - 1 + items.length) % items.length;
                        items[selectedIndex].classList.add('selected');
                        items[selectedIndex].scrollIntoView({ block: 'nearest' });
                    }
                } else if (e.key === 'Enter' && selectedIndex >= 0) {
                    e.preventDefault();
                    items[selectedIndex].click();
                } else if (e.key === 'Escape') {
                    this.hideOrderSuggestions();
                }
                return;
            }
        }

        // === ORDER TAGGING METHODS ===

        showOrderSuggestions(level, data = null) {
            let orderBox = document.getElementById('order-suggestions');
            if (!orderBox) {
                // Create order suggestions container
                const chatFooter = document.querySelector('.chat-footer');
                if (!chatFooter) return;
                orderBox = document.createElement('div');
                orderBox.id = 'order-suggestions';
                orderBox.className = 'order-suggestions';
                chatFooter.appendChild(orderBox);
            }

            orderBox.innerHTML = '';
            orderBox.style.display = 'block';
            this.orderTagState = level;

            if (level === 'department') {
                // Show department options
                const departments = [
                    { id: 'progi', name: '📦 Progi', icon: '📦' },
                ];

                const header = document.createElement('div');
                header.className = 'order-suggestion-header';
                header.innerHTML =
                    '<span>Wybierz dział:</span><button class="order-back-btn" onclick="window.globalChat.hideOrderSuggestions()">✕</button>';
                orderBox.appendChild(header);

                departments.forEach((dept, index) => {
                    const item = document.createElement('div');
                    item.className = 'order-suggestion-item' + (index === 0 ? ' selected' : '');
                    item.innerHTML = `<span class="order-icon">${dept.icon}</span><span>${dept.name}</span>`;
                    item.onclick = () => {
                        this.orderTagDepartment = dept.id;
                        this.showOrderSuggestions('type');
                    };
                    orderBox.appendChild(item);
                });
            } else if (level === 'type') {
                // Show type options (Hurt / Braki)
                const types = [
                    { id: 'hurt', name: '📋 Zamówienia Hurtowe', icon: '📋' },
                    { id: 'braki', name: '🛒 Zamówienia Braki', icon: '🛒' },
                ];

                const header = document.createElement('div');
                header.className = 'order-suggestion-header';
                header.innerHTML = `<button class="order-back-btn" onclick="window.globalChat.showOrderSuggestions('department')">⬅</button><span>${this.getDepartmentName(this.orderTagDepartment)}</span><button class="order-back-btn" onclick="window.globalChat.hideOrderSuggestions()">✕</button>`;
                orderBox.appendChild(header);

                types.forEach((type, index) => {
                    const item = document.createElement('div');
                    item.className = 'order-suggestion-item' + (index === 0 ? ' selected' : '');
                    item.innerHTML = `<span class="order-icon">${type.icon}</span><span>${type.name}</span>`;
                    item.onclick = () => {
                        this.orderTagType = type.id;
                        this.showOrderSuggestions('orders');
                    };
                    orderBox.appendChild(item);
                });
            } else if (level === 'orders') {
                // Fetch and show orders
                const header = document.createElement('div');
                header.className = 'order-suggestion-header';
                header.innerHTML = `<button class="order-back-btn" onclick="window.globalChat.showOrderSuggestions('type')">⬅</button><span>${this.getDepartmentName(this.orderTagDepartment)} - ${this.orderTagType === 'hurt' ? 'Hurtowe' : 'Braki'}</span><button class="order-back-btn" onclick="window.globalChat.hideOrderSuggestions()">✕</button>`;
                orderBox.appendChild(header);

                const loadingDiv = document.createElement('div');
                loadingDiv.className = 'order-loading';
                loadingDiv.textContent = 'Ładowanie zamówień...';
                orderBox.appendChild(loadingDiv);

                this.fetchOrdersForChat(this.orderTagDepartment, this.orderTagType);
            }
        }

        async fetchOrdersForChat(department, type) {
            const cacheKey = `${department}_${type}`;

            // Check cache first (valid for 30 seconds)
            if (
                this.orderTagCache[cacheKey] &&
                Date.now() - this.orderTagCache[cacheKey].timestamp < 30000
            ) {
                this.renderOrdersList(this.orderTagCache[cacheKey].data);
                return;
            }

            try {
                const serverUrl = window.CONFIG.API_URL;
                const response = await fetch(
                    `${serverUrl}/api/chat/orders?department=${department}&type=${type}`,
                );
                if (response.ok) {
                    const orders = await response.json();
                    this.orderTagCache[cacheKey] = { data: orders, timestamp: Date.now() };
                    this.renderOrdersList(orders);
                } else {
                    this.renderOrdersList([]);
                }
            } catch (err) {
                console.error('Error fetching orders for chat:', err);
                this.renderOrdersList([]);
            }
        }

        renderOrdersList(orders) {
            const orderBox = document.getElementById('order-suggestions');
            if (!orderBox) return;

            // Remove loading indicator
            const loading = orderBox.querySelector('.order-loading');
            if (loading) loading.remove();

            if (!orders || orders.length === 0) {
                const emptyDiv = document.createElement('div');
                emptyDiv.className = 'order-empty';
                emptyDiv.textContent = 'Brak zamówień';
                orderBox.appendChild(emptyDiv);
                return;
            }

            orders.forEach((order, index) => {
                const item = document.createElement('div');
                item.className = 'order-suggestion-item' + (index === 0 ? ' selected' : '');
                item.innerHTML = `
                    <div class="order-item-content">
                        <span class="order-id">#${order.id}</span>
                        <span class="order-name">${this.escapeHtml(order.name || order.id)}</span>
                        ${order.customer ? `<span class="order-customer">${this.escapeHtml(order.customer)}</span>` : ''}
                    </div>
                `;
                item.onclick = () => this.selectOrderTag(order);
                orderBox.appendChild(item);
            });
        }

        selectOrderTag(order) {
            const input = document.getElementById('chat-input');
            const text = input.value;
            const cursorPosition = input.selectionStart;
            // Replace the # with the order tag
            const left = text.slice(0, cursorPosition).replace(/#$/, '');
            const tag = `#[${order.department}:${order.type}:${order.id}] `;
            input.value = left + tag + text.slice(cursorPosition);
            input.focus();
            this.hideOrderSuggestions();
        }

        hideOrderSuggestions() {
            const box = document.getElementById('order-suggestions');
            if (box) box.style.display = 'none';
            this.orderTagState = null;
        }

        getDepartmentName(dept) {
            const names = { progi: 'Progi' };
            return names[dept] || dept;
        }

        // Navigate to order when clicking on order tag in message
        navigateToOrder(department, type, orderId) {
            // Build URL based on department and type
            let url = '';
            if (type === 'hurt') {
                if (department) url = `/dzialy/${department}/menu.html?highlight=${orderId}`;
            } else if (type === 'braki') {
                if (department) url = `/dzialy/${department}/braki.html?highlight=${orderId}`;
            }

            if (url) {
                window.open(url, '_blank');
            }
        }

        // === IMAGE UPLOAD METHODS ===

        handleImageSelect(event) {
            const file = event.target.files[0];
            if (!file) return;

            // Validate file type
            const allowedTypes = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
            if (!allowedTypes.includes(file.type)) {
                alert('Dozwolone są tylko pliki obrazów (JPG, PNG, GIF, WEBP)');
                event.target.value = '';
                return;
            }

            // Validate file size (5MB)
            if (file.size > 5 * 1024 * 1024) {
                alert('Plik jest za duży. Maksymalny rozmiar to 5MB.');
                event.target.value = '';
                return;
            }

            // Create preview
            const reader = new FileReader();
            reader.onload = (e) => {
                this.pendingImage = {
                    file: file,
                    previewUrl: e.target.result,
                };
                this.showImagePreview(e.target.result);
            };
            reader.readAsDataURL(file);
        }

        handlePaste(event) {
            const items = event.clipboardData?.items;
            if (!items) return;

            for (let i = 0; i < items.length; i++) {
                const item = items[i];

                // Check if the pasted item is an image
                if (item.type.startsWith('image/')) {
                    event.preventDefault(); // Prevent default paste behavior

                    const file = item.getAsFile();
                    if (!file) continue;

                    // Validate file size (5MB)
                    if (file.size > 5 * 1024 * 1024) {
                        alert('Wklejany obraz jest za duży. Maksymalny rozmiar to 5MB.');
                        return;
                    }

                    // Create preview using existing method logic
                    const reader = new FileReader();
                    reader.onload = (e) => {
                        this.pendingImage = {
                            file: file,
                            previewUrl: e.target.result,
                        };
                        this.showImagePreview(e.target.result);
                    };
                    reader.readAsDataURL(file);

                    return; // Only handle the first image
                }
            }
        }

        showImagePreview(url) {
            const previewArea = document.getElementById('image-preview-area');
            const previewImg = document.getElementById('image-preview-img');
            if (previewArea && previewImg) {
                previewImg.src = url;
                previewArea.style.display = 'flex';
            }
        }

        cancelImageUpload() {
            this.pendingImage = null;
            const previewArea = document.getElementById('image-preview-area');
            const fileInput = document.getElementById('chat-image-input');
            if (previewArea) previewArea.style.display = 'none';
            if (fileInput) fileInput.value = '';
        }

        async uploadImage(file) {
            const formData = new FormData();
            formData.append('image', file);

            try {
                const serverUrl = window.CONFIG.API_URL;
                const response = await fetch(`${serverUrl}/api/chat/upload`, {
                    method: 'POST',
                    body: formData,
                });

                if (!response.ok) {
                    const error = await response.json();
                    throw new Error(error.error || 'Upload failed');
                }

                const result = await response.json();
                return result.url;
            } catch (error) {
                console.error('Image upload error:', error);
                alert('Błąd podczas przesyłania zdjęcia: ' + error.message);
                return null;
            }
        }

        openImageModal(imageUrl) {
            // Create modal for full-size image view
            const modal = document.createElement('div');
            modal.className = 'chat-image-modal';
            modal.innerHTML = `<img src="${imageUrl}" alt="Pełny rozmiar">`;
            modal.onclick = () => modal.remove();
            document.body.appendChild(modal);
        }

        // === IMAGE EDITOR METHODS ===

        openImageEditor() {
            if (!this.pendingImage) return;

            // Initialize editor state
            this.editorState = {
                tool: 'draw',
                color: '#ff0000',
                brushSize: 4,
                isDrawing: false,
                startX: 0,
                startY: 0,
                undoStack: [],
                cropRect: null,
            };

            // Create editor modal if it doesn't exist
            let editorModal = document.getElementById('image-editor-modal');
            if (!editorModal) {
                editorModal = document.createElement('div');
                editorModal.id = 'image-editor-modal';
                editorModal.className = 'image-editor-modal';
                editorModal.innerHTML = `
                    <div class="image-editor-header">
                        <span class="image-editor-title">✏️ Edytor obrazu</span>
                        <button class="image-editor-close" onclick="window.globalChat.closeImageEditor()">Anuluj</button>
                    </div>
                    <div class="image-editor-toolbar">
                        <button class="editor-tool-btn active" data-tool="draw" onclick="window.globalChat.setEditorTool('draw')">🖌️ Rysuj</button>
                        <button class="editor-tool-btn" data-tool="crop" onclick="window.globalChat.setEditorTool('crop')">✂️ Przytnij</button>
                        <button class="editor-tool-btn" data-tool="text" onclick="window.globalChat.setEditorTool('text')">📝 Tekst</button>
                        <div class="editor-tool-separator"></div>
                        <input type="color" class="editor-color-picker" id="editor-color" value="#ff0000" onchange="window.globalChat.editorState.color = this.value" title="Kolor">
                        <input type="range" class="editor-size-slider" id="editor-size" min="1" max="20" value="4" onchange="window.globalChat.editorState.brushSize = parseInt(this.value)" title="Grubość">
                        <div class="editor-tool-separator"></div>
                        <input type="text" class="editor-text-input" id="editor-text-input" placeholder="Tekst..." style="display:none;">
                        <button class="editor-tool-btn" onclick="window.globalChat.undoEditorAction()">↩️ Cofnij</button>
                    </div>
                    <div class="image-editor-canvas-container">
                        <canvas id="image-editor-canvas"></canvas>
                    </div>
                    <div class="image-editor-footer">
                        <button class="editor-cancel-btn" onclick="window.globalChat.closeImageEditor()">Anuluj</button>
                        <button class="editor-save-btn" onclick="window.globalChat.saveEditorChanges()">💾 Zapisz zmiany</button>
                    </div>
                `;
                document.body.appendChild(editorModal);
            }

            editorModal.style.display = 'flex';
            this.initEditorCanvas();
        }

        initEditorCanvas() {
            const canvas = document.getElementById('image-editor-canvas');
            const ctx = canvas.getContext('2d');
            const img = new Image();

            img.onload = () => {
                // Scale image to fit reasonably
                const maxWidth = window.innerWidth * 0.8;
                const maxHeight = window.innerHeight * 0.6;
                let width = img.width;
                let height = img.height;

                if (width > maxWidth) {
                    height = height * (maxWidth / width);
                    width = maxWidth;
                }
                if (height > maxHeight) {
                    width = width * (maxHeight / height);
                    height = maxHeight;
                }

                canvas.width = width;
                canvas.height = height;
                ctx.drawImage(img, 0, 0, width, height);

                // Save initial state
                this.saveEditorState();

                // Add event listeners
                canvas.onmousedown = (e) => this.handleEditorMouseDown(e);
                canvas.onmousemove = (e) => this.handleEditorMouseMove(e);
                canvas.onmouseup = (e) => this.handleEditorMouseUp(e);
                canvas.onmouseleave = (e) => this.handleEditorMouseUp(e);

                // Touch support
                canvas.ontouchstart = (e) => {
                    e.preventDefault();
                    this.handleEditorMouseDown(e.touches[0]);
                };
                canvas.ontouchmove = (e) => {
                    e.preventDefault();
                    this.handleEditorMouseMove(e.touches[0]);
                };
                canvas.ontouchend = (e) => {
                    e.preventDefault();
                    this.handleEditorMouseUp(e);
                };
            };

            img.src = this.pendingImage.previewUrl;
        }

        setEditorTool(tool) {
            this.editorState.tool = tool;

            // Update button states
            document.querySelectorAll('.editor-tool-btn[data-tool]').forEach((btn) => {
                btn.classList.toggle('active', btn.dataset.tool === tool);
            });

            // Show/hide text input
            const textInput = document.getElementById('editor-text-input');
            if (textInput) {
                textInput.style.display = tool === 'text' ? 'block' : 'none';
            }

            // Update cursor
            const canvas = document.getElementById('image-editor-canvas');
            if (canvas) {
                canvas.style.cursor =
                    tool === 'crop' ? 'crosshair' : tool === 'text' ? 'text' : 'crosshair';
            }
        }

        handleEditorMouseDown(e) {
            const canvas = document.getElementById('image-editor-canvas');
            const rect = canvas.getBoundingClientRect();
            const x = e.clientX - rect.left;
            const y = e.clientY - rect.top;

            this.editorState.isDrawing = true;
            this.editorState.startX = x;
            this.editorState.startY = y;

            if (this.editorState.tool === 'draw') {
                const ctx = canvas.getContext('2d');
                ctx.beginPath();
                ctx.moveTo(x, y);
                ctx.strokeStyle = this.editorState.color;
                ctx.lineWidth = this.editorState.brushSize;
                ctx.lineCap = 'round';
                ctx.lineJoin = 'round';
            } else if (this.editorState.tool === 'text') {
                const text = document.getElementById('editor-text-input')?.value || '';
                if (text) {
                    this.saveEditorState();
                    const ctx = canvas.getContext('2d');
                    ctx.font = `${this.editorState.brushSize * 4 + 12}px Arial`;
                    ctx.fillStyle = this.editorState.color;
                    ctx.fillText(text, x, y);
                }
                this.editorState.isDrawing = false;
            }
        }

        handleEditorMouseMove(e) {
            if (!this.editorState.isDrawing) return;

            const canvas = document.getElementById('image-editor-canvas');
            const rect = canvas.getBoundingClientRect();
            const x = e.clientX - rect.left;
            const y = e.clientY - rect.top;

            if (this.editorState.tool === 'draw') {
                const ctx = canvas.getContext('2d');
                ctx.lineTo(x, y);
                ctx.stroke();
            } else if (this.editorState.tool === 'crop') {
                // Show crop selection preview (visual feedback)
                this.editorState.cropRect = {
                    x: Math.min(this.editorState.startX, x),
                    y: Math.min(this.editorState.startY, y),
                    width: Math.abs(x - this.editorState.startX),
                    height: Math.abs(y - this.editorState.startY),
                };
            }
        }

        handleEditorMouseUp(e) {
            if (!this.editorState.isDrawing) return;

            if (this.editorState.tool === 'draw') {
                this.saveEditorState();
            } else if (this.editorState.tool === 'crop' && this.editorState.cropRect) {
                const { x, y, width, height } = this.editorState.cropRect;
                if (width > 10 && height > 10) {
                    this.cropImage(x, y, width, height);
                }
                this.editorState.cropRect = null;
            }

            this.editorState.isDrawing = false;
        }

        cropImage(x, y, width, height) {
            const canvas = document.getElementById('image-editor-canvas');
            const ctx = canvas.getContext('2d');

            // Get cropped image data
            const imageData = ctx.getImageData(x, y, width, height);

            // Resize canvas and put cropped data
            canvas.width = width;
            canvas.height = height;
            ctx.putImageData(imageData, 0, 0);

            this.saveEditorState();
        }

        saveEditorState() {
            const canvas = document.getElementById('image-editor-canvas');
            if (!canvas) return;

            // Limit undo stack to 20 items
            if (this.editorState.undoStack.length >= 20) {
                this.editorState.undoStack.shift();
            }

            this.editorState.undoStack.push(canvas.toDataURL());
        }

        undoEditorAction() {
            if (this.editorState.undoStack.length <= 1) return;

            // Remove current state
            this.editorState.undoStack.pop();

            // Restore previous state
            const previousState = this.editorState.undoStack[this.editorState.undoStack.length - 1];
            const canvas = document.getElementById('image-editor-canvas');
            const ctx = canvas.getContext('2d');
            const img = new Image();

            img.onload = () => {
                canvas.width = img.width;
                canvas.height = img.height;
                ctx.drawImage(img, 0, 0);
            };
            img.src = previousState;
        }

        saveEditorChanges() {
            const canvas = document.getElementById('image-editor-canvas');
            if (!canvas) return;

            // Convert canvas to blob
            canvas.toBlob((blob) => {
                if (!blob) return;

                // Create a new file from the blob
                const file = new File([blob], 'edited-image.png', { type: 'image/png' });

                // Update pending image
                this.pendingImage = {
                    file: file,
                    previewUrl: canvas.toDataURL(),
                };

                // Update preview
                this.showImagePreview(this.pendingImage.previewUrl);

                // Close editor
                this.closeImageEditor();
            }, 'image/png');
        }

        closeImageEditor() {
            const editorModal = document.getElementById('image-editor-modal');
            if (editorModal) {
                editorModal.style.display = 'none';
            }
            this.editorState = null;
        }
    };

    // Closing brace for the if (typeof... check from top of file
}

if (!window.globalChat) {
    if (document.readyState === 'loading') {
        document.addEventListener(
            'DOMContentLoaded',
            () => (window.globalChat = new window.GlobalDepartmentChat()),
        );
    } else {
        window.globalChat = new window.GlobalDepartmentChat();
    }
}
