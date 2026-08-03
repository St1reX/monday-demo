const crypto = require('crypto');
const { hasUserModuleAccess } = require('../../permissions/access.service');
const { TICKET_STATUS } = require('../../../shared/constants/statuses.constants');
const {
    STATUS_SCOPE,
    createWorkflowStatusesService,
} = require('../../statuses/workflow-statuses.service');

function createTicketsService({ db }) {
    const prisma = db.prisma;
    const workflowStatusesService = createWorkflowStatusesService({ db });

    function createTicketId() {
        return `ticket_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    }

    function canManageTickets(user) {
        return hasUserModuleAccess(user, 'tickets', 'manage');
    }

    async function normalizeTicketStatus(status) {
        const workflowStatus = await workflowStatusesService.resolveStatus(
            prisma,
            STATUS_SCOPE.TICKET,
            status,
            { defaultCode: null },
        );
        return workflowStatus.code;
    }

    async function listStatuses() {
        return workflowStatusesService.listStatuses({ scope: STATUS_SCOPE.TICKET });
    }

    function canUserAccessTicket(user, ticket) {
        if (canManageTickets(user)) return true;
        if (Number(ticket.createdBy) === Number(user.id)) return true;
        return (ticket.assignees || []).some((assignee) => Number(assignee.userId) === Number(user.id));
    }

    function includeTicketRelations() {
        return {
            creator: { select: { username: true } },
            messages: {
                include: { user: { select: { username: true } } },
                orderBy: { createdAt: 'asc' },
            },
            assignees: {
                include: { user: { select: { username: true, avatar: true } } },
                orderBy: { assignedAt: 'asc' },
            },
        };
    }

    function toMessageResponse(message) {
        return {
            id: message.id,
            sender: message.user?.username || 'Użytkownik',
            userId: message.userId,
            text: message.text,
            timestamp: message.createdAt,
            isAdmin: message.isAdmin,
        };
    }

    function toTicketResponse(ticket) {
        return {
            id: ticket.id,
            title: ticket.title,
            department: ticket.department,
            status: ticket.status,
            createdAt: ticket.createdAt,
            updatedAt: ticket.updatedAt,
            closedAt: ticket.closedAt,
            createdBy: ticket.creator?.username || 'Nieznany',
            creatorId: ticket.createdBy,
            messages: (ticket.messages || []).map(toMessageResponse),
            assignees: (ticket.assignees || []).map((assignee) => ({
                id: assignee.userId,
                username: assignee.user?.username || null,
                avatar: assignee.user?.avatar || null,
                assignedAt: assignee.assignedAt,
            })),
        };
    }

    async function getTicketAccess(id, user) {
        const ticket = await prisma.ticket.findUnique({
            where: { id },
            include: includeTicketRelations(),
        });
        if (!ticket) return { error: 'NOT_FOUND' };
        if (!canUserAccessTicket(user, ticket)) return { error: 'FORBIDDEN' };
        return { ticket };
    }

    async function getTickets(user) {
        const where = canManageTickets(user)
            ? {}
            : {
                OR: [
                    { createdBy: Number(user.id) },
                    { assignees: { some: { userId: Number(user.id) } } },
                ],
            };

        const tickets = await prisma.ticket.findMany({
            where,
            include: includeTicketRelations(),
            orderBy: { createdAt: 'desc' },
        });

        return tickets.map(toTicketResponse);
    }

    async function createTicket({ title, description, department }, user) {
        const ticketId = createTicketId();
        const messageFromAdmin = canManageTickets(user);

        const ticket = await prisma.$transaction(async (tx) => {
            await tx.ticket.create({
                data: {
                    id: ticketId,
                    title,
                    department: department || 'Inne',
                    status: TICKET_STATUS.NEW,
                    createdBy: Number(user.id),
                },
            });
            await tx.ticketMessage.create({
                data: {
                    ticketId,
                    userId: Number(user.id),
                    text: description,
                    isAdmin: messageFromAdmin,
                },
            });
            return tx.ticket.findUnique({
                where: { id: ticketId },
                include: includeTicketRelations(),
            });
        });

        return { success: true, ticket: toTicketResponse(ticket) };
    }

    async function addTicketMessage(id, { text }, user) {
        const access = await getTicketAccess(id, user);
        if (access.error) return { error: access.error };

        const messageFromAdmin = canManageTickets(user);
        const message = await prisma.$transaction(async (tx) => {
            const created = await tx.ticketMessage.create({
                data: {
                    ticketId: id,
                    userId: Number(user.id),
                    text,
                    isAdmin: messageFromAdmin,
                },
                include: { user: { select: { username: true } } },
            });
            if (messageFromAdmin && access.ticket.status === TICKET_STATUS.NEW) {
                await tx.ticket.update({
                    where: { id },
                    data: { status: TICKET_STATUS.IN_PROGRESS },
                });
            }
            return created;
        });

        return { success: true, message: toMessageResponse(message) };
    }

    async function updateTicketStatus(id, status, user) {
        let normalizedStatus = null;
        try {
            normalizedStatus = await normalizeTicketStatus(status);
        } catch (error) {
            if (error.status === 400) return { error: 'INVALID_STATUS' };
            throw error;
        }
        if (!normalizedStatus) return { error: 'INVALID_STATUS' };

        const access = await getTicketAccess(id, user);
        if (access.error) return { error: access.error };
        const isTerminalStatus = [TICKET_STATUS.RESOLVED, TICKET_STATUS.CLOSED].includes(normalizedStatus);
        if (!canManageTickets(user) && !isTerminalStatus) return { error: 'FORBIDDEN' };

        await prisma.ticket.update({
            where: { id },
            data: {
                status: normalizedStatus,
                closedAt: [TICKET_STATUS.RESOLVED, TICKET_STATUS.CLOSED].includes(normalizedStatus) ? new Date() : null,
            },
        });

        return { success: true, status: normalizedStatus };
    }

    async function deleteTicket(id, user) {
        if (!canManageTickets(user)) return { error: 'FORBIDDEN' };

        const result = await prisma.ticket.deleteMany({ where: { id } });
        return result.count > 0;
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

module.exports = createTicketsService;
