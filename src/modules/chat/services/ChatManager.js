const { createChatInitPayload } = require('./chat-init.service');
const createGroupChatDbService = require('./group-chat-db.service');
const createPrivateChatDbService = require('./private-chat-db.service');

class ChatManager {
    constructor(io, { prisma } = {}) {
        this.io = io;
        this.MAX_HISTORY = 100;
        this.privateChat = prisma
            ? createPrivateChatDbService({ prisma, maxHistory: this.MAX_HISTORY })
            : null;
        this.groupChat = prisma
            ? createGroupChatDbService({ prisma, maxHistory: this.MAX_HISTORY })
            : null;
        this.onlineUsers = new Set();

        this.init();
    }

    init() {
        this.setupSocketIO();
        this.startPeriodicUpdates();
    }

    startPeriodicUpdates() {
        setInterval(() => {
            try {
                this.broadcastOnlineUsers();
            } catch (error) {
                console.error('[ChatManager] Error in periodic update:', error);
            }
        }, 15000);
    }

    generateMessageId(message) {
        return `${message.user || message.sender}_${message.timestamp}`;
    }

    async getAllGroups() {
        return this.groupChat ? this.groupChat.getAllGroupsObject() : {};
    }

    async createGroup(name, members, createdBy = 'admin') {
        if (!this.groupChat) return null;

        const newGroup = await this.groupChat.createGroup(name, members, createdBy);
        newGroup.members.forEach((member) => {
            this.io.to(`user_${member}`).emit('group_added', newGroup);
        });

        return newGroup;
    }

    async updateGroup(groupId, name, members) {
        if (!this.groupChat) return false;

        const result = await this.groupChat.updateGroup(groupId, name, members);
        if (!result) return false;

        const allInvolved = [...new Set([
            ...result.previousMembers,
            ...result.group.members,
        ])];
        const removedMembers = result.previousMembers.filter(
            (member) => !result.group.members.includes(member),
        );

        this.leaveGroupRoomForMembers(groupId, removedMembers);

        allInvolved.forEach((member) => {
            this.io.to(`user_${member}`).emit('group_updated', result.group);
        });

        return true;
    }

    async deleteGroup(groupId) {
        if (!this.groupChat) return false;

        const group = await this.groupChat.getGroup(groupId);
        const success = await this.groupChat.deleteGroup(groupId);
        if (success && group) {
            this.leaveGroupRoomForMembers(groupId, group.members);
            group.members.forEach((member) => {
                this.io.to(`user_${member}`).emit('group_deleted', { groupId });
            });
        }

        return success;
    }

    async getHistoryForAdmin(type, id) {
        if (type === 'group' && this.groupChat) {
            return this.groupChat.getGroupHistoryForAdmin(id);
        }
        if (type === 'private' && this.privateChat) {
            const [firstNick, secondNick] = String(id || '').split('_');
            if (!firstNick || !secondNick) return [];
            return this.privateChat.getConversationHistory(firstNick, secondNick);
        }
        return [];
    }

    async clearHistory(type, id) {
        try {
            if (type === 'group' && id) {
                return this.groupChat
                    ? this.groupChat.clearHistory(id)
                    : false;
            }

            if (type === 'private' && id) {
                return this.privateChat
                    ? this.privateChat.clearConversationByRoomId(id)
                    : false;
            }

            return false;
        } catch (error) {
            console.error('[ChatManager] Clear history error:', error);
            return false;
        }
    }

    setupSocketIO() {
        this.io.on('connection', (socket) => {
            this.handleConnection(socket).catch((error) => {
                console.error('[ChatManager] Connection error:', error);
                socket.disconnect(true);
            });
        });
    }

    async handleConnection(socket) {
        const clientIp = this.getClientIp(socket);
        const sessionUser = socket.request.session ? socket.request.session.user : null;

        if (!sessionUser) {
            socket.disconnect(true);
            return;
        }

        const identity = sessionUser.username;
        const userContext = {
            id: sessionUser.id,
            username: sessionUser.username,
            department: sessionUser.department,
        };
        this.attachSocketUser(socket, sessionUser, clientIp);
        this.joinInitialRooms(socket, identity, clientIp);
        await this.emitChatInit(socket, userContext, clientIp);
        this.registerMessageHandlers(socket, userContext);
    }

    getClientIp(socket) {
        return (socket.handshake.address || '').replace('::ffff:', '').replace('::1', '127.0.0.1');
    }

    attachSocketUser(socket, sessionUser, clientIp) {
        socket._userId = sessionUser.id;
        socket._identity = sessionUser.username;
        socket._clientIp = clientIp;
        socket._userDept = sessionUser.department || 'Ogólny';
    }

    joinInitialRooms(socket, identity, clientIp) {
        this.onlineUsers.add(identity);
        socket.join(clientIp);
        socket.join(`user_${identity}`);
    }

    async emitChatInit(socket, userContext, clientIp) {
        const identity = userContext.username;
        const [privateUnreadCounts, groups, groupUnreadCounts] = await Promise.all([
            this.privateChat ? this.privateChat.getUnreadCounts(identity) : Promise.resolve({}),
            this.groupChat ? this.groupChat.getUserGroups(userContext) : Promise.resolve({}),
            this.groupChat ? this.groupChat.getUnreadCounts(userContext) : Promise.resolve({}),
        ]);

        const { groupRooms, payload } = createChatInitPayload({
            clientIp,
            groups,
            groupUnreadCounts,
            identity,
            onlineUsers: this.onlineUsers,
            privateUnreadCounts,
        });

        groupRooms.forEach((room) => socket.join(room));
        this.broadcastOnlineUsers();
        socket.emit('chat_init', payload);
    }

    registerMessageHandlers(socket, userContext) {
        const identity = userContext.username;
        socket.on('private_message', (data) => {
            this.handlePrivateMessage(socket, identity, data).catch((error) => {
                console.error('[ChatManager] Private message error:', error);
                socket.emit('chat_error', { error: 'Private message failed' });
            });
        });
        socket.on('group_message', (data) => {
            this.handleGroupMessage(userContext, data).catch((error) => {
                console.error('[ChatManager] Group message error:', error);
                socket.emit('chat_error', { error: 'Group message failed' });
            });
        });
        socket.on('create_group', (data) => {
            this.handleCreateGroup(socket, userContext, data).catch((error) => {
                console.error('[ChatManager] Create group error:', error);
                socket.emit('chat_error', { error: 'Create group failed' });
            });
        });
        socket.on('update_group', (data) => {
            this.handleUpdateGroup(userContext, data).catch((error) => {
                console.error('[ChatManager] Update group error:', error);
                socket.emit('chat_error', { error: 'Update group failed' });
            });
        });
        socket.on('join_group_room', (data) => {
            this.handleJoinGroupRoom(socket, userContext, data).catch((error) => {
                console.error('[ChatManager] Join group error:', error);
            });
        });
        socket.on('get_group_history', (data) => {
            this.handleGetGroupHistory(socket, userContext, data).catch((error) => {
                console.error('[ChatManager] Group history error:', error);
            });
        });
        socket.on('get_private_history', (data) => {
            this.handleGetPrivateHistory(socket, identity, data).catch((error) => {
                console.error('[ChatManager] Private history error:', error);
            });
        });
        socket.on('request_chat_init', () => {
            this.emitChatInit(socket, userContext, socket._clientIp || this.getClientIp(socket)).catch((error) => {
                console.error('[ChatManager] Chat init refresh error:', error);
                socket.emit('chat_error', { error: 'Chat init failed' });
            });
        });
        socket.on('mark_read', (data) => {
            this.handleMarkRead(socket, data).catch((error) => {
                console.error('[ChatManager] Mark read error:', error);
            });
        });
        socket.on('disconnect', () => this.broadcastOnlineUsers());
    }

    async handlePrivateMessage(socket, identity, data) {
        const target = data.targetNick;
        if (!target || !this.privateChat) return;

        const message = await this.privateChat.createMessage(identity, data);
        if (!message) return;

        this.io.to(`user_${target}`).emit('private_message', message);
        socket.emit('private_message', message);
    }

    async handleGroupMessage(userContext, data) {
        if (!data.groupId || !this.groupChat) return;

        const message = await this.groupChat.createMessage(data.groupId, userContext, data);
        if (!message) return;

        this.io.to(`group_${data.groupId}`).emit('group_message', message);
    }

    async handleCreateGroup(socket, userContext, data) {
        if (!this.groupChat) return;

        const members = Array.isArray(data.members) ? data.members : [];
        const newGroup = await this.groupChat.createGroup(data.name, members, userContext);

        socket.join(`group_${newGroup.id}`);
        newGroup.members.forEach((member) => {
            this.io.to(`user_${member}`).emit('group_added', newGroup);
        });
    }

    async handleUpdateGroup(userContext, data) {
        if (!this.groupChat) return;

        const { groupId, name, members } = data;
        const canManage = await this.groupChat.isMember(String(groupId), userContext);
        if (!canManage) return;

        const updatedMembers = [...new Set([
            ...(Array.isArray(members) ? members : []),
            userContext.username,
        ])];
        const result = await this.groupChat.updateGroup(groupId, name, updatedMembers);
        if (!result) return;

        const allInvolved = [...new Set([
            ...result.previousMembers,
            ...result.group.members,
        ])];
        const removedMembers = result.previousMembers.filter(
            (member) => !result.group.members.includes(member),
        );

        this.leaveGroupRoomForMembers(groupId, removedMembers);

        allInvolved.forEach((member) => {
            this.io.to(`user_${member}`).emit('group_updated', result.group);
        });
    }

    async handleJoinGroupRoom(socket, userContext, data) {
        const groupId = data.groupId;
        if (this.groupChat && await this.groupChat.isMember(String(groupId), userContext)) {
            socket.join(`group_${groupId}`);
        }
    }

    async handleGetGroupHistory(socket, userContext, data) {
        if (!this.groupChat || !data.groupId) return;

        const conversation = await this.groupChat.getGroupState(data.groupId, userContext);
        socket.emit('group_history', {
            groupId: data.groupId,
            history: conversation.history,
            lastReadTimestamp: conversation.lastReadTimestamp,
        });
    }

    async handleGetPrivateHistory(socket, identity, data) {
        const target = data.targetNick;
        const conversation = this.privateChat
            ? await this.privateChat.getConversationState(identity, target)
            : { history: [], lastReadTimestamp: 0 };

        socket.emit('private_history', {
            targetNick: target,
            history: conversation.history,
            lastReadTimestamp: conversation.lastReadTimestamp,
        });
    }

    async handleMarkRead(socket, data) {
        const timestamp = data.timestamp;
        const user = socket._identity;

        if (data.groupId) {
            if (this.groupChat) {
                await this.groupChat.markGroupRead(data.groupId, {
                    id: socket._userId,
                    username: user,
                }, timestamp);
            }
        } else if (data.targetNick) {
            if (this.privateChat) {
                await this.privateChat.markConversationRead(user, data.targetNick, timestamp);
            }
        }
    }

    broadcastOnlineUsers() {
        const activeOnlineUsers = new Set();

        if (this.io && this.io.sockets) {
            for (const [, socket] of this.io.sockets.sockets) {
                if (socket._identity) {
                    activeOnlineUsers.add(socket._identity);
                }
            }
        }

        this.onlineUsers = activeOnlineUsers;
        this.io.emit('online_users', Array.from(this.onlineUsers));
    }

    leaveGroupRoomForMembers(groupId, members) {
        if (!this.io || !this.io.sockets || !Array.isArray(members) || members.length === 0) return;

        const removedMembers = new Set(members);
        for (const [, socket] of this.io.sockets.sockets) {
            if (removedMembers.has(socket._identity)) {
                socket.leave(`group_${groupId}`);
            }
        }
    }
}

module.exports = ChatManager;
