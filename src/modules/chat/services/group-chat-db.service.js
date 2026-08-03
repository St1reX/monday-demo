function createGroupChatDbService({ prisma, maxHistory = 100 }) {
    function normalizeText(value) {
        return typeof value === 'string' ? value : '';
    }

    function normalizeMembers(members, ownerUsername = null) {
        const names = Array.isArray(members) ? members : [];
        const normalized = names
            .map((member) => String(member || '').trim())
            .filter(Boolean);

        if (ownerUsername) normalized.push(ownerUsername);

        return [...new Set(normalized)];
    }

    function createGroupId() {
        return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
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

    function createMetadata(data, user) {
        return {
            dept: data.dept || user.department || null,
            replyTo: data.replyTo || null,
        };
    }

    function toClientGroup(group) {
        const members = Array.isArray(group.members)
            ? group.members.map((member) => member.user.username)
            : [];

        return {
            id: group.id,
            name: group.name,
            members,
            createdBy: group.createdBy ? group.createdBy.username : 'admin',
            createdAt: group.createdAt.getTime(),
        };
    }

    function toGroupsObject(groups) {
        return groups.reduce((result, group) => {
            result[group.id] = toClientGroup(group);
            return result;
        }, {});
    }

    function toClientMessage(message) {
        const metadata = message.metadata || {};
        const imageUrl = getImageUrl(message.attachments);

        return {
            id: String(message.id),
            groupId: message.groupId,
            user: message.user.username,
            sender: message.user.username,
            dept: metadata.dept || message.user.department || null,
            text: message.text,
            timestamp: message.createdAt.getTime(),
            ...(imageUrl ? { imageUrl } : {}),
            ...(metadata.replyTo ? { replyTo: metadata.replyTo } : {}),
        };
    }

    function includeGroupRelations() {
        return {
            createdBy: { select: { username: true } },
            members: {
                include: {
                    user: { select: { username: true } },
                },
                orderBy: { addedAt: 'asc' },
            },
        };
    }

    function includeMessageRelations() {
        return {
            user: { select: { username: true, department: true } },
        };
    }

    function getIdentityUsername(identity) {
        return typeof identity === 'object' && identity !== null
            ? identity.username
            : identity;
    }

    function getIdentityId(identity) {
        if (typeof identity !== 'object' || identity === null) return null;
        const id = Number(identity.id);
        return Number.isInteger(id) ? id : null;
    }

    async function getUser(identity) {
        const id = getIdentityId(identity);
        if (id) {
            return prisma.appUser.findUnique({
                where: { id },
                select: {
                    id: true,
                    username: true,
                    department: true,
                },
            });
        }

        const username = getIdentityUsername(identity);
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

    async function getUsersByNames(usernames) {
        if (usernames.length === 0) return [];

        return prisma.appUser.findMany({
            where: { username: { in: usernames } },
            select: { id: true, username: true },
        });
    }

    async function isMember(groupId, username) {
        const user = await getUser(username);
        if (!user) return false;

        const membership = await prisma.chatGroupMember.findUnique({
            where: {
                groupId_userId: {
                    groupId,
                    userId: user.id,
                },
            },
            select: { userId: true },
        });

        return Boolean(membership);
    }

    async function getGroup(groupId) {
        const group = await prisma.chatGroup.findUnique({
            where: { id: String(groupId) },
            include: includeGroupRelations(),
        });

        return group ? toClientGroup(group) : null;
    }

    async function getAllGroupsObject() {
        const groups = await prisma.chatGroup.findMany({
            include: includeGroupRelations(),
            orderBy: { createdAt: 'asc' },
        });

        return toGroupsObject(groups);
    }

    async function getUserGroups(identity) {
        const user = await getUser(identity);
        if (!user) return {};

        const groups = await prisma.chatGroup.findMany({
            where: {
                members: {
                    some: { userId: user.id },
                },
            },
            include: includeGroupRelations(),
            orderBy: { createdAt: 'asc' },
        });

        return toGroupsObject(groups);
    }

    async function createGroup(name, members, createdByIdentity = 'admin') {
        const creator = await getUser(createdByIdentity);
        const groupName = normalizeText(name).trim();
        const memberNames = normalizeMembers(members, creator ? creator.username : null);
        const users = await getUsersByNames(memberNames);

        if (!groupName) {
            throw new Error('Group name is required');
        }

        if (users.length < 2) {
            throw new Error('Group requires at least two existing users');
        }

        const groupId = createGroupId();
        const group = await prisma.$transaction(async (tx) => {
            await tx.chatGroup.create({
                data: {
                    id: groupId,
                    name: groupName,
                    ...(creator ? { createdById: creator.id } : {}),
                },
            });

            await tx.chatGroupMember.createMany({
                data: users.map((user) => ({
                    groupId,
                    userId: user.id,
                })),
                skipDuplicates: true,
            });

            return tx.chatGroup.findUnique({
                where: { id: groupId },
                include: includeGroupRelations(),
            });
        });

        return toClientGroup(group);
    }

    async function updateGroup(groupId, name, members) {
        const groupName = normalizeText(name).trim();
        const group = await prisma.chatGroup.findUnique({
            where: { id: String(groupId) },
            include: {
                members: { include: { user: { select: { username: true } } } },
            },
        });

        if (!group) return null;

        if (!groupName) {
            throw new Error('Group name is required');
        }

        const memberNames = normalizeMembers(members);
        const users = await getUsersByNames(memberNames);
        if (users.length < 2) {
            throw new Error('Group requires at least two existing users');
        }

        const nextUserIds = new Set(users.map((user) => user.id));
        const currentUserIds = new Set(group.members.map((member) => member.userId));
        const toAdd = users.filter((user) => !currentUserIds.has(user.id));
        const toRemove = [...currentUserIds].filter((userId) => !nextUserIds.has(userId));

        const updated = await prisma.$transaction(async (tx) => {
            if (toRemove.length > 0) {
                await tx.chatGroupMember.deleteMany({
                    where: {
                        groupId: String(groupId),
                        userId: { in: toRemove },
                    },
                });
            }

            if (toAdd.length > 0) {
                await tx.chatGroupMember.createMany({
                    data: toAdd.map((user) => ({
                        groupId: String(groupId),
                        userId: user.id,
                    })),
                    skipDuplicates: true,
                });
            }

            return tx.chatGroup.update({
                where: { id: String(groupId) },
                data: { name: groupName },
                include: includeGroupRelations(),
            });
        });

        return {
            group: toClientGroup(updated),
            previousMembers: group.members.map((member) => member.user.username),
        };
    }

    async function deleteGroup(groupId) {
        const existing = await prisma.chatGroup.findUnique({
            where: { id: String(groupId) },
            select: { id: true },
        });

        if (!existing) return false;

        await prisma.chatGroup.delete({
            where: { id: String(groupId) },
        });

        return true;
    }

    async function createMessage(groupId, username, data) {
        const user = await getUser(username);
        if (!user) return null;

        const membership = await prisma.chatGroupMember.findUnique({
            where: {
                groupId_userId: {
                    groupId: String(groupId),
                    userId: user.id,
                },
            },
            select: { groupId: true },
        });

        if (!membership) return null;

        const message = await prisma.$transaction(async (tx) => {
            const attachments = createAttachments(data);
            const createdMessage = await tx.chatGroupMessage.create({
                data: {
                    groupId: String(groupId),
                    userId: user.id,
                    text: normalizeText(data.text),
                    ...(attachments ? { attachments } : {}),
                    metadata: createMetadata(data, user),
                },
            });

            await tx.chatGroupMessageRead.create({
                data: {
                    messageId: createdMessage.id,
                    userId: user.id,
                },
            });

            return tx.chatGroupMessage.findUnique({
                where: { id: createdMessage.id },
                include: includeMessageRelations(),
            });
        });

        return toClientMessage(message);
    }

    async function getGroupState(groupId, username) {
        if (username && !(await isMember(String(groupId), username))) {
            return {
                history: [],
                lastReadTimestamp: 0,
            };
        }

        const user = username ? await getUser(username) : null;

        const [messages, lastReadMessage] = await Promise.all([
            prisma.chatGroupMessage.findMany({
                where: { groupId: String(groupId) },
                include: includeMessageRelations(),
                orderBy: [
                    { createdAt: 'desc' },
                    { id: 'desc' },
                ],
                take: maxHistory,
            }),
            user
                ? prisma.chatGroupMessage.findFirst({
                    where: {
                        groupId: String(groupId),
                        userId: { not: user.id },
                        reads: {
                            some: { userId: user.id },
                        },
                    },
                    orderBy: [
                        { createdAt: 'desc' },
                        { id: 'desc' },
                    ],
                    select: { createdAt: true },
                })
                : Promise.resolve(null),
        ]);

        return {
            history: messages.reverse().map(toClientMessage),
            lastReadTimestamp: lastReadMessage ? lastReadMessage.createdAt.getTime() : 0,
        };
    }

    async function getGroupHistoryForAdmin(groupId) {
        const state = await getGroupState(groupId, null);
        return state.history;
    }

    async function markGroupRead(groupId, username, timestamp) {
        const user = await getUser(username);
        if (!user) return;

        const readUntil = Number.isFinite(Number(timestamp))
            ? new Date(Number(timestamp))
            : new Date();

        const unreadMessages = await prisma.chatGroupMessage.findMany({
            where: {
                groupId: String(groupId),
                userId: { not: user.id },
                createdAt: { lte: readUntil },
                reads: {
                    none: { userId: user.id },
                },
            },
            select: { id: true },
        });

        if (unreadMessages.length === 0) return;

        await prisma.chatGroupMessageRead.createMany({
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

        const groups = await prisma.chatGroup.findMany({
            where: {
                members: {
                    some: { userId: user.id },
                },
            },
            select: { id: true },
        });

        const groupIds = groups.map((group) => group.id);
        if (groupIds.length === 0) return {};

        const unreadMessages = await prisma.chatGroupMessage.findMany({
            where: {
                groupId: { in: groupIds },
                userId: { not: user.id },
                reads: {
                    none: { userId: user.id },
                },
            },
            select: { groupId: true },
        });

        return unreadMessages.reduce((counts, message) => {
            counts[message.groupId] = (counts[message.groupId] || 0) + 1;
            return counts;
        }, {});
    }

    async function clearHistory(groupId) {
        const existing = await prisma.chatGroup.findUnique({
            where: { id: String(groupId) },
            select: { id: true },
        });

        if (!existing) return false;

        await prisma.chatGroupMessage.deleteMany({
            where: { groupId: String(groupId) },
        });

        return true;
    }

    return {
        clearHistory,
        createGroup,
        createMessage,
        deleteGroup,
        getAllGroupsObject,
        getGroup,
        getGroupHistoryForAdmin,
        getGroupState,
        getUnreadCounts,
        getUserGroups,
        isMember,
        updateGroup,
    };
}

module.exports = createGroupChatDbService;
