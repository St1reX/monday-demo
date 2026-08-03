const createOrderChatStorage = require('./order-chat-storage.service');
const createOrderChatDbService = require('./order-chat-db.service');
const { broadcastToPages } = require('../../../shared/sockets/broadcast-helpers');
const { hasUserModuleAccess } = require('../../permissions/access.service');

class OrderChatManager {
    constructor(io, { prisma } = {}) {
        this.io = io;
        this.storage = createOrderChatStorage();
        this.MAX_HISTORY = 500;
        this.TYPING_TIMEOUT = 3000;
        this.orderChat = prisma
            ? createOrderChatDbService({ prisma, maxHistory: this.MAX_HISTORY })
            : null;
        this.typingUsers = {};

        this.ready = this.init();
    }

    async init() {
        this.setupSocketIO();
        await this.storage.ensureDirs();
    }

    generateMessageId() {
        return `${Date.now()}_${Math.random().toString(36).substring(2, 11)}`;
    }

    async saveImage(orderId, messageId, base64Data) {
        try {
            return await this.storage.saveImage(orderId, messageId, base64Data);
        } catch (error) {
            console.error('[OrderChatManager] Image save error:', error);
            return null;
        }
    }

    async deleteImage(imagePath) {
        try {
            return await this.storage.deleteImage(imagePath);
        } catch (error) {
            console.error('[OrderChatManager] Image delete error:', error);
            return false;
        }
    }

    async getUnreadCount(orderId, userId) {
        await this.ready;
        return this.orderChat ? this.orderChat.getUnreadCount(orderId, userId) : 0;
    }

    async getTotalMessageCount(orderId) {
        await this.ready;
        return this.orderChat ? this.orderChat.getTotalMessageCount(orderId) : 0;
    }

    async getAllUnreadCounts(userId, orderIds) {
        const counts = {};
        await Promise.all(
            orderIds.map(async (orderId) => {
                counts[orderId] = await this.getUnreadCount(orderId, userId);
            }),
        );
        return counts;
    }

    async getAllTotalMessageCounts(orderIds) {
        const counts = {};
        await Promise.all(
            orderIds.map(async (orderId) => {
                counts[orderId] = await this.getTotalMessageCount(orderId);
            }),
        );
        return counts;
    }

    async getUnreadPresenceByOrder() {
        await this.ready;
        return this.orderChat ? this.orderChat.getUnreadPresenceByOrder() : {};
    }

    setupSocketIO() {
        this.io.on('connection', (socket) => this.handleConnection(socket));
    }

    handleConnection(socket) {
        const sessionUser = socket.request.session?.user;
        if (!sessionUser) {
            socket.disconnect(true);
            return;
        }

        const userContext = this.createUserContext(sessionUser);
        this.attachSocketUser(socket, userContext);
        this.registerSocketHandlers(socket, userContext);
    }

    createUserContext(sessionUser) {
        return {
            userId: sessionUser.username,
            userDept: sessionUser.department || 'Ogólny',
            canManageChat: hasUserModuleAccess(sessionUser, 'chat', 'manage'),
            userAvatar: sessionUser.avatar || null,
        };
    }

    attachSocketUser(socket, { userId, userDept, canManageChat, userAvatar }) {
        socket._userId = userId;
        socket._userDept = userDept;
        socket._canManageChat = canManageChat;
        socket._userAvatar = userAvatar;
    }

    registerSocketHandlers(socket, userContext) {
        socket.on('order_chat:join', (data) => this.handleJoin(socket, userContext, data));
        socket.on('order_chat:leave', (data) => this.handleLeave(socket, userContext, data));
        socket.on('order_chat:message', (data) => this.handleMessage(socket, userContext, data));
        socket.on('order_chat:read', (data) => this.handleRead(userContext, data));
        socket.on('order_chat:delete', (data) => this.handleDelete(socket, userContext, data));
        socket.on('order_chat:typing:start', (data) => this.handleTypingStartEvent(userContext, data));
        socket.on('order_chat:typing:stop', (data) => this.handleTypingStopEvent(userContext, data));
        socket.on('order_chat:unread_counts', (data) => this.handleUnreadCounts(socket, userContext, data));
        socket.on('disconnect', () => this.handleDisconnect(userContext));
    }

    async handleJoin(socket, { userId }, data) {
        const { orderId } = data || {};
        if (!orderId) return;

        const roomName = this.getRoomName(orderId);
        socket.join(roomName);
        socket._currentOrderId = orderId;

        const messages = await this.getVisibleMessages(orderId, userId);
        const unreadCount = await this.getUnreadCount(orderId, userId);

        socket.emit('order_chat:history', {
            orderId,
            messages,
            unreadCount,
        });

        socket.to(roomName).emit('order_chat:user_joined', {
            userId,
            timestamp: Date.now(),
        });
    }

    handleLeave(socket, { userId }, data) {
        const { orderId } = data || {};
        if (!orderId) return;

        socket.leave(this.getRoomName(orderId));
        delete socket._currentOrderId;
        this.stopTyping(orderId, userId);
    }

    async handleMessage(socket, userContext, data) {
        const { orderId, text, image } = data || {};
        if (!orderId || (!text?.trim() && !image)) return;
        if (!this.orderChat) return;

        let imagePath = null;
        if (image) {
            imagePath = await this.saveImage(orderId, this.generateMessageId(), image);
        }

        const message = await this.orderChat.createMessage({
            imagePath,
            orderId,
            text,
            userContext,
        });
        if (!message) return;

        this.io.to(this.getRoomName(orderId)).emit('order_chat:message:new', {
            orderId,
            message: {
                ...message,
                isMine: false,
            },
        });

        socket.emit('order_chat:message:confirm', {
            orderId,
            messageId: message.id,
            timestamp: message.timestamp,
        });
    }

    async handleRead({ userId }, data) {
        const { orderId } = data || {};
        if (!orderId) return;

        await this.markAsRead(orderId, userId);
    }

    async handleDelete(socket, { userId, canManageChat }, data) {
        const { orderId, messageId } = data || {};
        if (!orderId || !messageId || !this.orderChat) return;

        const message = await this.orderChat.getMessage(orderId, messageId);
        if (!message) {
            socket.emit('order_chat:error', { message: 'Wiadomosc nie znaleziona' });
            return;
        }

        const canDelete = message.user.username === userId || canManageChat;
        if (!canDelete) {
            socket.emit('order_chat:error', { message: 'Brak uprawnien do usuniecia' });
            return;
        }

        await this.orderChat.softDeleteMessage({
            orderId,
            messageId,
            deletedByUsername: userId,
        });

        this.io.to(this.getRoomName(orderId)).emit('order_chat:message:deleted', {
            orderId,
            messageId: String(messageId),
            deletedBy: userId,
        });
    }

    handleTypingStartEvent({ userId }, data) {
        const { orderId } = data || {};
        if (!orderId) return;

        this.handleTypingStart(orderId, userId, userId);
    }

    handleTypingStopEvent({ userId }, data) {
        const { orderId } = data || {};
        if (!orderId) return;

        this.handleTypingStop(orderId, userId);
    }

    async handleUnreadCounts(socket, { userId }, data) {
        const { orderIds } = data || {};
        if (!Array.isArray(orderIds)) return;

        const [counts, totalCounts] = await Promise.all([
            this.getAllUnreadCounts(userId, orderIds),
            this.getAllTotalMessageCounts(orderIds),
        ]);
        socket.emit('order_chat:unread_counts', { counts, totalCounts });
    }

    handleDisconnect({ userId }) {
        Object.keys(this.typingUsers).forEach((orderId) => {
            this.handleTypingStop(orderId, userId);
        });
    }

    async getVisibleMessages(orderId, userId) {
        await this.ready;
        return this.orderChat ? this.orderChat.getVisibleMessages(orderId, userId) : [];
    }

    async markAsRead(orderId, userId) {
        await this.ready;
        if (this.orderChat) {
            await this.orderChat.markAsRead(orderId, userId);
        }

        const timestamp = Date.now();
        this.io.to(this.getRoomName(orderId)).emit('order_chat:message:read', {
            orderId,
            userId,
            timestamp,
        });

        broadcastToPages(this.io, [
            'order-chat-integration',
            'warehouse-menu',
            'orders-menu',
            'progi-index',
        ], 'order_chat:message:read_by_other', {
            orderId,
            userId,
            timestamp,
        });
    }

    handleTypingStart(orderId, userId, userName) {
        if (this.typingUsers[orderId]?.[userId]) {
            clearTimeout(this.typingUsers[orderId][userId]);
        }

        if (!this.typingUsers[orderId]) {
            this.typingUsers[orderId] = {};
        }

        this.io.to(this.getRoomName(orderId)).emit('order_chat:typing', {
            orderId,
            userId,
            userName,
            isTyping: true,
        });

        this.typingUsers[orderId][userId] = setTimeout(() => {
            this.handleTypingStop(orderId, userId);
        }, this.TYPING_TIMEOUT);
    }

    handleTypingStop(orderId, userId) {
        if (this.typingUsers[orderId]?.[userId]) {
            clearTimeout(this.typingUsers[orderId][userId]);
            delete this.typingUsers[orderId][userId];

            this.io.to(this.getRoomName(orderId)).emit('order_chat:typing', {
                orderId,
                userId,
                isTyping: false,
            });
        }
    }

    stopTyping(orderId, userId) {
        this.handleTypingStop(orderId, userId);
    }

    getRoomName(orderId) {
        return `order_${orderId}`;
    }
}

module.exports = OrderChatManager;
