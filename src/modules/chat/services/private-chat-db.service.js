function createPrivateChatDbService({ prisma, maxHistory = 100 }) {
    function normalizeText(value) {
        return typeof value === 'string' ? value : '';
    }

    function createAttachments(data) {
        if (!data.imageUrl) return null;

        return [{
            type: 'image',
            url: data.imageUrl,
        }];
    }

    function getImageUrl(attachments) {
        if (!Array.isArray(attachments)) return null;

        const image = attachments.find((attachment) => attachment && attachment.type === 'image');
        return image ? image.url : null;
    }

    function createMetadata(data, sender) {
        return {
            dept: data.dept || sender.department || null,
            replyTo: data.replyTo || null,
        };
    }

    function toClientMessage(message) {
        const metadata = message.metadata || {};
        const imageUrl = getImageUrl(message.attachments);

        return {
            id: message.id,
            user: message.sender.username,
            sender: message.sender.username,
            target: message.recipient.username,
            targetNick: message.recipient.username,
            dept: metadata.dept || message.sender.department || null,
            text: message.text,
            timestamp: message.createdAt.getTime(),
            ...(imageUrl ? { imageUrl } : {}),
            ...(metadata.replyTo ? { replyTo: metadata.replyTo } : {}),
        };
    }

    function getConversationWhere(userId, partnerId) {
        return {
            OR: [
                { senderId: userId, recipientId: partnerId },
                { senderId: partnerId, recipientId: userId },
            ],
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
            },
        });
    }

    async function getConversationState(username, partnerUsername) {
        const [user, partner] = await Promise.all([
            getUser(username),
            getUser(partnerUsername),
        ]);

        if (!user || !partner) {
            return {
                history: [],
                lastReadTimestamp: 0,
            };
        }

        const [messages, lastReadMessage] = await Promise.all([
            prisma.chatPrivateMessage.findMany({
                where: getConversationWhere(user.id, partner.id),
                include: {
                    sender: { select: { username: true, department: true } },
                    recipient: { select: { username: true } },
                },
                orderBy: [
                    { createdAt: 'desc' },
                    { id: 'desc' },
                ],
                take: maxHistory,
            }),
            prisma.chatPrivateMessage.findFirst({
                where: {
                    senderId: partner.id,
                    recipientId: user.id,
                    reads: {
                        some: { userId: user.id },
                    },
                },
                orderBy: [
                    { createdAt: 'desc' },
                    { id: 'desc' },
                ],
                select: { createdAt: true },
            }),
        ]);

        return {
            history: messages.reverse().map(toClientMessage),
            lastReadTimestamp: lastReadMessage ? lastReadMessage.createdAt.getTime() : 0,
        };
    }

    async function getConversationHistory(username, partnerUsername) {
        const conversation = await getConversationState(username, partnerUsername);
        return conversation.history;
    }

    async function createMessage(senderUsername, data) {
        const recipientUsername = data.targetNick || data.target;
        const [sender, recipient] = await Promise.all([
            getUser(senderUsername),
            getUser(recipientUsername),
        ]);

        if (!sender || !recipient) return null;

        const message = await prisma.$transaction(async (tx) => {
            const attachments = createAttachments(data);
            const createdMessage = await tx.chatPrivateMessage.create({
                data: {
                    senderId: sender.id,
                    recipientId: recipient.id,
                    text: normalizeText(data.text),
                    ...(attachments ? { attachments } : {}),
                    metadata: createMetadata(data, sender),
                },
            });

            await tx.chatPrivateMessageRead.create({
                data: {
                    messageId: createdMessage.id,
                    userId: sender.id,
                },
            });

            return tx.chatPrivateMessage.findUnique({
                where: { id: createdMessage.id },
                include: {
                    sender: { select: { username: true, department: true } },
                    recipient: { select: { username: true } },
                },
            });
        });

        return toClientMessage(message);
    }

    async function markConversationRead(username, partnerUsername, timestamp) {
        const [user, partner] = await Promise.all([
            getUser(username),
            getUser(partnerUsername),
        ]);

        if (!user || !partner) return;

        const readUntil = Number.isFinite(Number(timestamp))
            ? new Date(Number(timestamp))
            : new Date();

        const unreadMessages = await prisma.chatPrivateMessage.findMany({
            where: {
                senderId: partner.id,
                recipientId: user.id,
                createdAt: { lte: readUntil },
                reads: {
                    none: { userId: user.id },
                },
            },
            select: { id: true },
        });

        if (unreadMessages.length === 0) return;

        await prisma.chatPrivateMessageRead.createMany({
            data: unreadMessages.map((message) => ({
                messageId: message.id,
                userId: user.id,
            })),
            skipDuplicates: true,
        });
    }

    async function getUnreadCounts(username) {
        const user = await getUser(username);
        if (!user) return {};

        const unreadMessages = await prisma.chatPrivateMessage.findMany({
            where: {
                recipientId: user.id,
                reads: {
                    none: { userId: user.id },
                },
            },
            include: {
                sender: { select: { username: true } },
            },
        });

        return unreadMessages.reduce((counts, message) => {
            counts[message.sender.username] = (counts[message.sender.username] || 0) + 1;
            return counts;
        }, {});
    }

    async function clearConversationByRoomId(roomId) {
        const parts = String(roomId || '').split('_');
        if (parts.length !== 2) return false;

        const [firstUser, secondUser] = await Promise.all([
            getUser(parts[0]),
            getUser(parts[1]),
        ]);

        if (!firstUser || !secondUser) return false;

        await prisma.chatPrivateMessage.deleteMany({
            where: getConversationWhere(firstUser.id, secondUser.id),
        });

        return true;
    }

    return {
        clearConversationByRoomId,
        createMessage,
        getConversationHistory,
        getConversationState,
        getUnreadCounts,
        markConversationRead,
    };
}

module.exports = createPrivateChatDbService;
