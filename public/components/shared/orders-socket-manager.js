class OrdersSocketManager {
    constructor() {
        this.socket = null;
        this.reconnectAttempts = 0;
        this.maxReconnectAttempts = 10;
        this.reconnectDelay = 1000;
        this.callbacks = new Map();
        this.claimedByPage = false;
        this.connect();
    }

    connect() {
        try {
            this.socket = window.createOrdersSocket();

            this.socket.addEventListener('open', () => {
                console.log('[OrdersSocket] Połączono');
                this.reconnectAttempts = 0;
                this.emit('connected');
            });

            this.socket.addEventListener('message', (event) => {
                try {
                    const data = JSON.parse(event.data);
                    if (data.type === 'pong') return;
                    this.emit('message', data);
                } catch (error) {
                    console.error('[OrdersSocket] Error parsing message:', error);
                }
            });

            this.socket.addEventListener('close', () => {
                console.log('[OrdersSocket] Połączenie zamknięte');
                this.emit('disconnected');
                if (!this.claimedByPage) {
                    this.scheduleReconnect();
                }
            });

            this.socket.addEventListener('error', (error) => {
                console.error('[OrdersSocket] Błąd połączenia:', error);
                this.emit('error', error);
            });
        } catch (error) {
            console.error('[OrdersSocket] Error creating connection:', error);
            this.scheduleReconnect();
        }
    }

    claimSocket() {
        this.claimedByPage = true;
        if (!this.socket || this.socket.readyState === WebSocket.CLOSED) {
            this.connect();
        }
        const claimedSocket = this.socket;
        if (claimedSocket.readyState === WebSocket.OPEN) {
            setTimeout(() => {
                if (
                    this.socket === claimedSocket &&
                    claimedSocket.readyState === WebSocket.OPEN &&
                    typeof claimedSocket.onopen === 'function'
                ) {
                    claimedSocket.onopen();
                }
            }, 0);
        }
        return this.socket;
    }

    scheduleReconnect() {
        if (this.reconnectAttempts >= this.maxReconnectAttempts) return;

        this.reconnectAttempts++;
        const delay = this.reconnectDelay * Math.pow(2, this.reconnectAttempts - 1);

        setTimeout(() => {
            if (!this.claimedByPage) {
                this.connect();
            }
        }, delay);
    }

    send(data) {
        if (this.socket && this.socket.readyState === WebSocket.OPEN) {
            this.socket.send(JSON.stringify(data));
            return true;
        }

        console.log('[OrdersSocket] Nie można wysłać - połączenie zamknięte');
        return false;
    }

    on(event, callback) {
        if (!this.callbacks.has(event)) {
            this.callbacks.set(event, []);
        }
        this.callbacks.get(event).push(callback);
    }

    emit(event, data) {
        if (this.callbacks.has(event)) {
            this.callbacks.get(event).forEach((callback) => {
                try {
                    callback(data);
                } catch (error) {
                    console.error('Error in orders socket event callback:', error);
                }
            });
        }
    }

}

window.ordersSocketManager = new OrdersSocketManager();
