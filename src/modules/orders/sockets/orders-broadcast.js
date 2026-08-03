const {
    broadcastToDepartmentPage,
    broadcastToRooms,
    broadcastToView,
} = require('../../../shared/sockets/broadcast-helpers');
const createGlobalToastBroadcast = require('../../../shared/sockets/global-toast-broadcast');
const { getMessageRooms } = require('./orders-message-rooms');

function createOrdersBroadcast({ getIo }) {
    const globalToastBroadcast = createGlobalToastBroadcast({ io: getIo });

    function broadcastMessage(data, options = {}) {
        const rooms = getMessageRooms(data);
        broadcastToRooms(getIo, rooms, 'orders_update', data, options);
    }

    function broadcastUpdate(table, data, tab = null) {
        broadcastMessage({ tab: tab || table, orders: data });
    }

    function broadcastViewUpdate(page, tab, data, options = {}) {
        broadcastToView(getIo, page, tab, 'orders_update', data, options);
    }

    function broadcastDepartmentMenuUpdate(department, data, options = {}) {
        broadcastToDepartmentPage(getIo, department, 'orders-menu', 'orders_update', data, options);
    }

    function broadcastOrderNotesUpdated(department, orderId, uwagi, options = {}) {
        broadcastDepartmentMenuUpdate(department, {
            type: 'order_notes_updated',
            department,
            orderId,
            uwagi,
            ...(options.sourceClientId ? { sourceClientId: options.sourceClientId } : {}),
        }, options);
    }

    function broadcastDepartmentNotification(notification) {
        globalToastBroadcast.broadcastToast(notification);
    }

    function broadcastLaserUpdate(data = {}) {
        broadcastToView(getIo, 'auth-widget', 'all', 'laser_update', data);
    }

    return {
        broadcastDepartmentNotification,
        broadcastDepartmentMenuUpdate,
        broadcastLaserUpdate,
        broadcastMessage,
        broadcastOrderNotesUpdated,
        broadcastUpdate,
        broadcastViewUpdate,
    };
}

module.exports = createOrdersBroadcast;
