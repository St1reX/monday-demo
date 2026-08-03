function createOrderChatDbService({ prisma, maxHistory = 500 }) {
    function normalizeText(value) {
        return typeof value === 'string' ? value.trim() : '';
    }

    function getImagePath(attachments) {
        if (!Array.isArray(attachments)) return null;

        const image = attachments.find((attachment) => attachment && attachment.type === 'image');
        return image ? image.path : null;
    }

    function toClientMessage(message, currentUsername) {
        const metadata = message.metadata || {};
        const imagePath = getImagePath(message.attachments);

        return {
            id: String(message.id),
            userId: message.user.username,
            userName: message.user.username,
            userDept: metadata.userDept || message.user.department || null,
            userAvatar: metadata.userAvatar || message.user.avatar || null,
            text: message.deletedAt ? '' : message.text,
            timestamp: message.createdAt.getTime(),
            deleted: Boolean(message.deletedAt),
            deletedAt: message.deletedAt ? message.deletedAt.getTime() : undefined,
            deletedBy: message.deletedBy ? message.deletedBy.username : undefined,
            readBy: Array.isArray(message.reads)
                ? message.reads.map((read) => read.user.username)
                : [],
            isMine: currentUsername ? message.user.username === currentUsername : false,
            ...(imagePath ? { image: imagePath, hasImage: true } : {}),
        };
    }

    async function getUser(username) {
        if (!username) return null;

        return prisma.appUser.findUnique({
            where: { username },
            select: {
                id: true,
                username: true,
                department: true,
                avatar: true,
            },
        });
    }

    function includeMessageRelations() {
        return {
            user: { select: { username: true, department: true, avatar: true } },
            deletedBy: { select: { username: true } },
            reads: {
                include: {
                    user: { select: { username: true } },
                },
            },
        };
    }

    async function getVisibleMessages(orderId, currentUsername) {
        const messages = await prisma.chatOrderMessage.findMany({
            where: { orderId: String(orderId) },
            include: includeMessageRelations(),
            orderBy: [
                { createdAt: 'desc' },
                { id: 'desc' },
            ],
            take: maxHistory,
        });

        return messages
            .reverse()
            .filter((message) => !message.deletedAt)
            .map((message) => toClientMessage(message, currentUsername));
    }

    async function getMessage(orderId, messageId) {
        const numericId = Number(messageId);
        if (!Number.isInteger(numericId)) return null;

        return prisma.chatOrderMessage.findFirst({
            where: {
                id: numericId,
                orderId: String(orderId),
            },
            include: includeMessageRelations(),
        });
    }

    async function createMessage({ imagePath, orderId, text, userContext }) {
        const user = await getUser(userContext.userId);
        if (!user) return null;

        const attachments = imagePath
            ? [{ type: 'image', path: imagePath }]
            : null;

        const message = await prisma.$transaction(async (tx) => {
            const createdMessage = await tx.chatOrderMessage.create({
                data: {
                    orderId: String(orderId),
                    userId: user.id,
                    text: normalizeText(text),
                    ...(attachments ? { attachments } : {}),
                    metadata: {
                        userDept: userContext.userDept || user.department || null,
                        userAvatar: userContext.userAvatar || user.avatar || null,
                    },
                },
            });

            await tx.chatOrderMessageRead.create({
                data: {
                    messageId: createdMessage.id,
                    userId: user.id,
                },
            });

            return tx.chatOrderMessage.findUnique({
                where: { id: createdMessage.id },
                include: includeMessageRelations(),
            });
        });

        return toClientMessage(message, user.username);
    }

    async function getUnreadCount(orderId, username) {
        const user = await getUser(username);
        if (!user) return 0;

        return prisma.chatOrderMessage.count({
            where: {
                orderId: String(orderId),
                deletedAt: null,
                userId: { not: user.id },
                reads: {
                    none: { userId: user.id },
                },
            },
        });
    }

    async function getTotalMessageCount(orderId) {
        return prisma.chatOrderMessage.count({
            where: {
                orderId: String(orderId),
                deletedAt: null,
            },
        });
    }

    async function markAsRead(orderId, username) {
        const user = await getUser(username);
        if (!user) return;

        const unreadMessages = await prisma.chatOrderMessage.findMany({
            where: {
                orderId: String(orderId),
                deletedAt: null,
                userId: { not: user.id },
                reads: {
                    none: { userId: user.id },
                },
            },
            select: { id: true },
        });

        if (unreadMessages.length === 0) return;

        await prisma.chatOrderMessageRead.createMany({
            data: unreadMessages.map((message) => ({
                messageId: message.id,
                userId: user.id,
            })),
            skipDuplicates: true,
        });
    }

    async function softDeleteMessage({ orderId, messageId, deletedByUsername }) {
        const [message, deletedBy] = await Promise.all([
            getMessage(orderId, messageId),
            getUser(deletedByUsername),
        ]);

        if (!message || !deletedBy || message.deletedAt) return null;

        const updated = await prisma.chatOrderMessage.update({
            where: { id: message.id },
            data: {
                deletedAt: new Date(),
                deletedById: deletedBy.id,
            },
            include: includeMessageRelations(),
        });

        return toClientMessage(updated, deletedBy.username);
    }

    async function getUnreadPresenceByOrder() {
        const messages = await prisma.chatOrderMessage.findMany({
            where: { deletedAt: null },
            select: {
                orderId: true,
                reads: { select: { userId: true } },
            },
        });

        return messages.reduce((counts, message) => {
            if (counts[message.orderId]) return counts;
            if ((message.reads || []).length <= 1) {
                counts[message.orderId] = 1;
            }
            return counts;
        }, {});
    }

    return {
        createMessage,
        getMessage,
        getTotalMessageCount,
        getUnreadCount,
        getUnreadPresenceByOrder,
        getVisibleMessages,
        markAsRead,
        softDeleteMessage,
    };
}

module.exports = createOrderChatDbService;
