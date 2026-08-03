const {
    departmentPage,
} = require('../../../shared/sockets/broadcast-helpers');
const {
    normalizePresenceValue,
    pageRoom,
    tabRoom,
} = require('../../../shared/sockets/presence');

const DEPARTMENT_MENU_EVENTS = new Set([
    'date_updated',
    'progress_update',
    'dataUpdate',
    'order_notes_updated',
]);

function departmentOrdersMenuRoom(department) {
    return pageRoom(departmentPage(normalizePresenceValue(department || 'progi'), 'orders-menu'));
}

function getMessageRooms(data) {
    const rooms = new Set();

    if (data.archiveTable) {
        rooms.add(tabRoom(data.archiveTable));
        return [...rooms];
    }

    if (data.type === 'rolls_update') {
        rooms.add(pageRoom('sheets'));
        return [...rooms];
    }

    if (DEPARTMENT_MENU_EVENTS.has(data.type)) {
        rooms.add(departmentOrdersMenuRoom(data.department));
        return [...rooms];
    }

    if (!data.tab) {
        return [...rooms];
    }

    rooms.add(tabRoom(data.tab));
    rooms.add(pageRoom('warehouse-menu'));

    if (normalizePresenceValue(data.tab) === 'orders_list') {
        rooms.add(departmentOrdersMenuRoom(data.department));
    }

    if (data.type === 'statusUpdate') {
        rooms.add(pageRoom('progi-magazyn'));
        rooms.add(departmentOrdersMenuRoom(data.department));
    }

    return [...rooms];
}

module.exports = {
    getMessageRooms,
};
