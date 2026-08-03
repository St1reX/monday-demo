const createTicketsController = require('../controllers/tickets.controller');
const createTicketsService = require('../services/tickets.service');

function setupTicketsRoutes(app, { db, requireAuth, ticketsBroadcast }) {
    const ticketsService = createTicketsService({ db });
    const controller = createTicketsController({ ticketsService, ticketsBroadcast });

    app.get('/api/tickets', requireAuth, controller.getTickets);
    app.get('/api/tickets/statuses', requireAuth, controller.listStatuses);
    app.post('/api/tickets', requireAuth, controller.createTicket);
    app.post('/api/tickets/:id/messages', requireAuth, controller.addTicketMessage);
    app.post('/api/tickets/:id/status', requireAuth, controller.updateTicketStatus);
    app.delete('/api/tickets/:id', requireAuth, controller.deleteTicket);
}

module.exports = setupTicketsRoutes;
