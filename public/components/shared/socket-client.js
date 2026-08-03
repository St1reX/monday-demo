(function initializeAppSocketClient() {
    if (window.appSocketClient) return;

    let socket = null;
    let socketPromise = null;
    let socketIoLoadPromise = null;
    const CLIENT_ID_KEY = 'appSocketClientId';
    const clientId = getOrCreateClientId();

    function getOrCreateClientId() {
        try {
            const existing = window.sessionStorage?.getItem(CLIENT_ID_KEY);
            if (existing) return existing;
            const next = `client-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
            window.sessionStorage?.setItem(CLIENT_ID_KEY, next);
            return next;
        } catch (error) {
            return `client-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
        }
    }

    function loadSocketIoClient() {
        if (typeof window.io !== 'undefined') {
            return Promise.resolve();
        }

        if (!socketIoLoadPromise) {
            socketIoLoadPromise = new Promise((resolve, reject) => {
                const existingScript = document.querySelector('script[src="/socket.io/socket.io.js"]');
                const script = existingScript || document.createElement('script');

                script.addEventListener('load', resolve, { once: true });
                script.addEventListener('error', reject, { once: true });

                if (!existingScript) {
                    script.src = '/socket.io/socket.io.js';
                    document.head.appendChild(script);
                }
            });
        }

        return socketIoLoadPromise;
    }

    function getSocket(options = {}) {
        if (socket) {
            return Promise.resolve(socket);
        }

        if (!socketPromise) {
            socketPromise = loadSocketIoClient().then(() => {
                const url = options.url || window.location.origin;
                const socketOptions = {
                    path: '/socket.io/',
                    withCredentials: true,
                    ...(options.socketOptions || {}),
                };
                socket = window.io(url, socketOptions);
                return socket;
            });
        }

        return socketPromise;
    }

    function emitPresence(presenceUpdate) {
        return getSocket().then((sharedSocket) => {
            sharedSocket.emit('page_presence', { ...(presenceUpdate || {}), clientId });
            return sharedSocket;
        });
    }

    function subscribePresence(presenceUpdate) {
        return getSocket().then((sharedSocket) => {
            sharedSocket.emit('page_presence_subscribe', { ...(presenceUpdate || {}), clientId });
            return sharedSocket;
        });
    }

    window.appSocketClient = {
        emitPresence,
        getClientId: () => clientId,
        getSocket,
        subscribePresence,
    };
})();
