const { pageRoom, tabRoom, viewRoom } = require('./presence');

function getSocketIo(ioOrGetter) {
    return typeof ioOrGetter === 'function' ? ioOrGetter() : ioOrGetter;
}

function getClientId(socket) {
    return socket.data.presence?.clientId || socket.data.clientInstanceId || null;
}

function normalizeRooms(rooms) {
    return [...new Set((Array.isArray(rooms) ? rooms : [rooms]).filter(Boolean))];
}

function broadcastToRooms(ioOrGetter, rooms, eventName, payload, options = {}) {
    const io = getSocketIo(ioOrGetter);
    const targetRooms = normalizeRooms(rooms);
    if (!io || targetRooms.length === 0) return;

    if (options.excludeSocket) {
        options.excludeSocket.to(targetRooms).emit(eventName, payload);
        return;
    }

    if (options.excludeClientId) {
        io.in(targetRooms)
            .fetchSockets()
            .then((sockets) => {
                sockets.forEach((socket) => {
                    if (getClientId(socket) !== options.excludeClientId) {
                        socket.emit(eventName, payload);
                    }
                });
            })
            .catch((error) => {
                console.error('[SOCKET] Failed to fetch sockets for rooms:', error);
            });
        return;
    }

    io.to(targetRooms).emit(eventName, payload);
}

function broadcastToAll(ioOrGetter, eventName, payload) {
    const io = getSocketIo(ioOrGetter);
    if (!io) return;
    io.emit(eventName, payload);
}

function broadcastToPage(ioOrGetter, page, eventName, payload, options = {}) {
    broadcastToRooms(ioOrGetter, pageRoom(page), eventName, payload, options);
}

function broadcastToPages(ioOrGetter, pages, eventName, payload, options = {}) {
    const targetPages = Array.isArray(pages) ? pages : [pages];
    broadcastToRooms(ioOrGetter, targetPages.map(pageRoom), eventName, payload, options);
}

function broadcastToTab(ioOrGetter, tab, eventName, payload, options = {}) {
    broadcastToRooms(ioOrGetter, tabRoom(tab), eventName, payload, options);
}

function broadcastToView(ioOrGetter, page, tab, eventName, payload, options = {}) {
    broadcastToRooms(ioOrGetter, viewRoom(page, tab), eventName, payload, options);
}

function departmentPage(department, page) {
    return `${department || 'progi'}-${page}`;
}

function broadcastToDepartmentPage(ioOrGetter, department, page, eventName, payload, options = {}) {
    broadcastToPage(ioOrGetter, departmentPage(department, page), eventName, payload, options);
}

module.exports = {
    broadcastToDepartmentPage,
    broadcastToAll,
    broadcastToPage,
    broadcastToPages,
    broadcastToRooms,
    broadcastToTab,
    broadcastToView,
    departmentPage,
};
