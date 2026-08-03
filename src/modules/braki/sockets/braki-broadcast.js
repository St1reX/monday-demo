const createGlobalToastBroadcast = require('../../../shared/sockets/global-toast-broadcast');
const { broadcastToView } = require('../../../shared/sockets/broadcast-helpers');

function createBrakiBroadcast({ io }) {
    const globalToastBroadcast = createGlobalToastBroadcast({ io });

    function broadcastShortageAdded(department, orderId, orderData) {
        globalToastBroadcast.broadcastToast({
            type: 'shortage_added',
            department: department,
            shortage: {
                id: orderId,
                skuCode: orderData['SKU'],
                model: orderData.Nazwa,
            },
            order: orderData,
        });
    }

    function broadcastViewUpdate(page, tab, data, options = {}) {
        broadcastToView(() => io, page, tab, 'orders_update', data, options);
    }

    function broadcastLaserUpdate(data = {}) {
        broadcastToView(() => io, 'auth-widget', 'all', 'laser_update', data);
    }

    return { broadcastLaserUpdate, broadcastShortageAdded, broadcastViewUpdate };
}

module.exports = createBrakiBroadcast;
