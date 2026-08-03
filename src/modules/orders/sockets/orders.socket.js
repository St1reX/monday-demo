const { updateSocketPresence } = require('../../../shared/sockets/presence');

function setupOrdersSocket({ io, ordersBroadcast }) {
    io.on('connection', (socket) => {
        const clientIp = socket.handshake.address.replace('::ffff:', '');

        socket.on('orders_message', (message) => {
            try {
                const data = typeof message === 'string' ? JSON.parse(message) : message;
                if (data.type === 'ping') {
                    socket.emit('orders_update', { type: 'pong', timestamp: Date.now() });
                    return;
                }

                if (data.type === 'page_presence') {
                    updateSocketPresence(socket, data);
                    return;
                }

                if (data.tab && data.orders) {
                    ordersBroadcast.broadcastMessage(data);
                } else if (data.type === 'new_braki_product' && data.product) {
                    ordersBroadcast.broadcastMessage(data, { excludeSocket: socket });
                } else if (data.type === 'rolls_update' && data.rollsData) {
                    ordersBroadcast.broadcastMessage(data, { excludeSocket: socket });
                } else if (data.type === 'dataUpdate' && data.action === 'newOrder') {
                    ordersBroadcast.broadcastMessage(data, { excludeSocket: socket });
                } else {
                    console.warn(`Unknown or invalid WebSocket message from ${clientIp}: `, data);
                }
            } catch (e) {
                console.error(`[SERVER] Error processing WebSocket message from ${clientIp}: `, e);
                console.error('[SERVER] Raw message:', String(message));
            }
        });
    });
}

module.exports = setupOrdersSocket;
