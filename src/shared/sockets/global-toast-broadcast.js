const { broadcastToAll } = require('./broadcast-helpers');

function createGlobalToastBroadcast({ io }) {
    function broadcastToast(notification) {
        broadcastToAll(io, 'department_notification', notification);
    }

    return { broadcastToast };
}

module.exports = createGlobalToastBroadcast;
