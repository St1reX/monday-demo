const { broadcastToPages } = require('../../../shared/sockets/broadcast-helpers');

const TICKETS_UPDATE_PAGES = [
    'tickets-widget',
    'auth-widget',
    'admin-projects',
];

function createTicketsBroadcast({ io }) {
    function broadcastTicketsUpdate(tickets) {
        broadcastToPages(io, TICKETS_UPDATE_PAGES, 'tickets_update', { tickets: tickets || [] });
    }

    return { broadcastTicketsUpdate };
}

module.exports = createTicketsBroadcast;
