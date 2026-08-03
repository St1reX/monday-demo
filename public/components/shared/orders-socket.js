(function initializeOrdersSocketAdapter() {
    const CONNECTING = 0;
    const OPEN = 1;
    const CLOSING = 2;
    const CLOSED = 3;
    let socketIoLoadPromise = null;

    function inferPagePresence() {
        const pathname = window.location.pathname.toLowerCase();
        const tab = new URLSearchParams(window.location.search).get('tab');
        const dept = new URLSearchParams(window.location.search).get('dept');
        const matchesPath = (...paths) => paths.some((path) => pathname.endsWith(path));
        const departmentMatch = pathname.match(/\/dzialy\/([^/]+)\//);
        const department = departmentMatch?.[1] || 'progi';

        if (matchesPath('/dzialy/progi/order.html', '/dzialy/progi/index.html', '/dzialy/progi/')) {
            return { page: `${department}-index`, tab: tab || 'default' };
        }
        if (pathname.endsWith('/braki.html') && department !== 'magazyn') {
            return { page: `${department}-braki`, tab: `braki_orders_${department}` };
        }
        if (pathname.endsWith('/dzialy/progi/braki_archive.html')) {
            return { page: 'braki-archive', tab: 'braki_archive_orders' };
        }
        if (matchesPath('/dzialy/laser/index.html', '/dzialy/laser/')) {
            return { page: 'laser', tab: 'all' };
        }
        if (pathname.endsWith('/menu.html') && department !== 'magazyn') {
            return { page: `${department}-orders-menu`, tab: dept || 'all' };
        }
        if (pathname.endsWith('/dzialy/progi/blachy.html')) {
            return { page: 'sheets', tab: 'all' };
        }
        return null;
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

    function createOrdersSocket() {
        const listeners = {
            open: new Set(),
            message: new Set(),
            close: new Set(),
            error: new Set(),
        };

        function dispatchEvent(type, event) {
            const propertyHandler = adapter[`on${type}`];
            if (typeof propertyHandler === 'function') {
                propertyHandler(event);
            }
            listeners[type].forEach((listener) => listener(event));
        }

        const adapter = {
            readyState: CONNECTING,
            onopen: null,
            onmessage: null,
            onclose: null,
            onerror: null,
            addEventListener(type, listener) {
                listeners[type]?.add(listener);
            },
            removeEventListener(type, listener) {
                listeners[type]?.delete(listener);
            },
            send(message) {
                if (adapter.readyState !== OPEN || !adapter.socket) {
                    throw new Error('Orders socket is not open');
                }

                const data = typeof message === 'string' ? JSON.parse(message) : message;
                adapter.socket.emit('orders_message', data);
            },
            close() {
                if (!adapter.socket) return;
                adapter.readyState = CLOSING;
                adapter.socket.disconnect();
            },
            socket: null,
        };

        loadSocketIoClient()
            .then(() => {
                const socket = window.io(window.location.origin, { path: '/socket.io/' });
                adapter.socket = socket;

                socket.on('connect', () => {
                    adapter.readyState = OPEN;
                    const presence = inferPagePresence();
                    if (presence) {
                        socket.emit('orders_message', {
                            type: 'page_presence',
                            action: 'enter',
                            clientId: window.orderPageClientId || null,
                            ...presence,
                        });
                    }
                    dispatchEvent('open');
                });

                socket.on('orders_update', (data) => {
                    dispatchEvent('message', { data: JSON.stringify(data) });
                });

                socket.on('connect_error', (error) => {
                    dispatchEvent('error', error);
                });

                socket.on('disconnect', (reason) => {
                    adapter.readyState = socket.active ? CONNECTING : CLOSED;
                    if (!socket.active) {
                        dispatchEvent('close', {
                            code: reason === 'io client disconnect' ? 1000 : 1006,
                        });
                    }
                });
            })
            .catch((error) => {
                adapter.readyState = CLOSED;
                dispatchEvent('error', error);
                dispatchEvent('close', { code: 1006 });
            });

        return adapter;
    }

    window.createOrdersSocket = createOrdersSocket;
})();
