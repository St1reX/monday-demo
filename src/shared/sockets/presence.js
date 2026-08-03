function normalizePresenceValue(value) {
    return String(value || '')
        .trim()
        .toLowerCase();
}

function pageRoom(page) {
    return `presence:page:${normalizePresenceValue(page)}`;
}

function tabRoom(tab) {
    return `presence:tab:${normalizePresenceValue(tab)}`;
}

function viewRoom(page, tab) {
    return `presence:view:${normalizePresenceValue(page)}:${normalizePresenceValue(tab)}`;
}

function getPresenceRooms(page, tab) {
    return [pageRoom(page), tabRoom(tab), viewRoom(page, tab)];
}

function clearSocketPresence(socket) {
    const previousPresence = socket.data.presence;
    if (previousPresence) {
        getPresenceRooms(previousPresence.page, previousPresence.tab).forEach((room) =>
            socket.leave(room),
        );
    }
    socket.data.presence = null;
}

function updateSocketPresence(socket, presenceUpdate) {
    const action = presenceUpdate.action === 'leave' ? 'leave' : 'enter';
    const page = String(presenceUpdate.page || '');
    const tab = String(presenceUpdate.tab || '');
    const clientId = String(presenceUpdate.clientId || '');

    socket.data.clientInstanceId = clientId || socket.data.clientInstanceId || null;
    clearSocketPresence(socket);

    if (action === 'leave') {
        return null;
    }

    if (!page || !tab) {
        return null;
    }

    socket.data.presence = {
        page,
        tab,
        clientId: clientId || socket.data.clientInstanceId || null,
        updatedAt: Date.now(),
    };
    getPresenceRooms(page, tab).forEach((room) => socket.join(room));
    return socket.data.presence;
}

function setupSocketPresence({ io }) {
    io.on('connection', (socket) => {
        socket.data.presence = null;
        socket.data.presenceSubscriptions = [];
        socket.data.clientInstanceId = null;

        socket.on('page_presence', (presenceUpdate, acknowledge) => {
            const presence = updateSocketPresence(socket, presenceUpdate || {});
            if (typeof acknowledge === 'function') {
                acknowledge({ success: true, presence });
            }
        });

        socket.on('page_presence_subscribe', (presenceUpdate, acknowledge) => {
            const page = String(presenceUpdate?.page || '');
            const tab = String(presenceUpdate?.tab || '');
            const clientId = String(presenceUpdate?.clientId || '');

            socket.data.clientInstanceId = clientId || socket.data.clientInstanceId || null;

            if (!page || !tab) {
                if (typeof acknowledge === 'function') {
                    acknowledge({ success: false, presence: null });
                }
                return;
            }

            const subscription = {
                page,
                tab,
                clientId: clientId || socket.data.clientInstanceId || null,
                updatedAt: Date.now(),
            };
            getPresenceRooms(page, tab).forEach((room) => socket.join(room));
            socket.data.presenceSubscriptions.push(subscription);

            if (typeof acknowledge === 'function') {
                acknowledge({ success: true, presence: subscription });
            }
        });
    });
}

module.exports = {
    clearSocketPresence,
    getPresenceRooms,
    normalizePresenceValue,
    pageRoom,
    setupSocketPresence,
    tabRoom,
    updateSocketPresence,
    viewRoom,
};
