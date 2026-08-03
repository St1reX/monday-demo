const {
    broadcastToAll,
    broadcastToPages,
    broadcastToView,
    departmentPage,
} = require('../../../shared/sockets/broadcast-helpers');
const createGlobalToastBroadcast = require('../../../shared/sockets/global-toast-broadcast');

const MAGAZYN_STATUS_PAGES = [
    'warehouse-menu',
    departmentPage('progi', 'magazyn'),
];
const MISSING_ITEMS_PAGES = [
    departmentPage('progi', 'magazyn'),
    departmentPage('progi', 'index'),
    departmentPage('progi', 'braki'),
];

function createWarehouseBroadcast({ io }) {
    const globalToastBroadcast = createGlobalToastBroadcast({ io });

    function broadcastMagazynStatus(statusUpdate) {
        broadcastToPages(io, MAGAZYN_STATUS_PAGES, 'magazyn_status_update', statusUpdate);
    }

    function broadcastDepartmentNotification(notification) {
        globalToastBroadcast.broadcastToast(notification);
    }

    function broadcastMissingItemsUpdate() {
        broadcastToPages(io, MISSING_ITEMS_PAGES, 'update_brak');
    }

    function broadcastOrderItemsUpdate(warehouseOrderId, payload, options = {}) {
        broadcastToView(
            io,
            'warehouse-order-detail',
            String(warehouseOrderId),
            'warehouse_order_items_updated',
            payload,
            options,
        );
    }

    function broadcastDriverUpdate(payload) {
        broadcastToAll(io, 'driver_api_update', payload);
    }

    return {
        broadcastDepartmentNotification,
        broadcastDriverUpdate,
        broadcastMagazynStatus,
        broadcastMissingItemsUpdate,
        broadcastOrderItemsUpdate,
    };
}

module.exports = createWarehouseBroadcast;
