function createTicketsController({ ticketsService, ticketsBroadcast }) {
    function sendTicketError(res, error) {
        console.error('Ticket operation failed:', error);
        return res.status(500).json({ error: 'Ticket operation failed' });
    }

    async function broadcastTickets(user) {
        if (!ticketsBroadcast) return;
        try {
            ticketsBroadcast.broadcastTicketsUpdate(await ticketsService.getTickets(user));
        } catch (error) {
            console.error('Error broadcasting tickets:', error);
        }
    }

    async function getTickets(req, res) {
        try {
            res.json(await ticketsService.getTickets(req.session.user));
        } catch (error) {
            sendTicketError(res, error);
        }
    }

    async function listStatuses(req, res) {
        try {
            res.json(await ticketsService.listStatuses());
        } catch (error) {
            sendTicketError(res, error);
        }
    }

    async function createTicket(req, res) {
        const { title, description, department } = req.body;
        if (!title || !description) {
            return res.status(400).json({ error: 'Title and description are required' });
        }

        try {
            const result = await ticketsService.createTicket({ title, description, department }, req.session.user);
            await broadcastTickets(req.session.user);
            res.json(result);
        } catch (error) {
            sendTicketError(res, error);
        }
    }

    async function addTicketMessage(req, res) {
        const { text } = req.body;
        if (!text) return res.status(400).json({ error: 'Message text is required' });

        try {
            const result = await ticketsService.addTicketMessage(req.params.id, { text }, req.session.user);
            if (result.error === 'NOT_FOUND') return res.status(404).json({ error: 'Ticket not found' });
            if (result.error === 'FORBIDDEN') {
                return res
                    .status(403)
                    .json({ error: 'Zabronione: możesz odpowiadać tylko na własne lub przypisane zgłoszenia' });
            }
            await broadcastTickets(req.session.user);
            res.json(result);
        } catch (error) {
            sendTicketError(res, error);
        }
    }

    async function updateTicketStatus(req, res) {
        const { status } = req.body;
        if (!status) return res.status(400).json({ error: 'Status is required' });

        try {
            const result = await ticketsService.updateTicketStatus(req.params.id, status, req.session.user);
            if (!result) return res.status(404).json({ error: 'Ticket not found' });
            if (result.error === 'NOT_FOUND') return res.status(404).json({ error: 'Ticket not found' });
            if (result.error === 'FORBIDDEN') return res.status(403).json({ error: 'Forbidden' });
            if (result.error === 'INVALID_STATUS') return res.status(400).json({ error: 'Invalid status' });
            await broadcastTickets(req.session.user);
            res.json(result);
        } catch (error) {
            sendTicketError(res, error);
        }
    }

    async function deleteTicket(req, res) {
        try {
            const result = await ticketsService.deleteTicket(req.params.id, req.session.user);
            if (result?.error === 'FORBIDDEN') return res.status(403).json({ error: 'Forbidden' });
            if (!result) {
                return res.status(404).json({ error: 'Ticket not found' });
            }
            await broadcastTickets(req.session.user);
            res.json({ success: true });
        } catch (error) {
            sendTicketError(res, error);
        }
    }

    return {
        addTicketMessage,
        createTicket,
        deleteTicket,
        getTickets,
        listStatuses,
        updateTicketStatus,
    };
}

module.exports = createTicketsController;
