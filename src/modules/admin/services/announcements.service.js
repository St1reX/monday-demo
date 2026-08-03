const { hasUserModuleAccess } = require('../../permissions/access.service');

function serviceError(status, message, body, cause) {
    const error = new Error(message);
    error.status = status;
    error.body = body;
    error.cause = cause;
    return error;
}

function serviceResult(body, status = 200) {
    return { status, body };
}

function getUserDepartments(user) {
    return String(user?.department || '')
        .split(',')
        .map((department) => department.trim().toLowerCase())
        .filter(Boolean);
}

function canManageAnnouncements(user) {
    return Boolean(
        user &&
        (hasUserModuleAccess(user, 'announcements', 'manage') || getUserDepartments(user).includes('zarzadca')),
    );
}

function toAnnouncementRow(announcement, extras = {}) {
    return {
        id: announcement.id,
        title: announcement.title,
        content: announcement.content,
        target: announcement.target,
        created_by: announcement.createdBy,
        created_at: announcement.createdAt,
        creator_name: announcement.author?.username || null,
        ...extras,
    };
}

function toCommentRow(comment) {
    return {
        id: comment.id,
        announcement_id: comment.announcementId,
        user_id: comment.userId,
        parent_comment_id: comment.parentCommentId,
        comment: comment.comment,
        created_at: comment.createdAt,
        username: comment.user?.username || 'Użytkownik',
    };
}

function isAnnouncementVisibleForUser(announcement, user) {
    if (hasUserModuleAccess(user, 'announcements', 'manage')) return true;

    const target = announcement.target;
    if (!target || target === 'all' || target === '') return true;

    try {
        const targets = JSON.parse(target);
        if (Array.isArray(targets)) return targets.includes(user.username || '');
    } catch (parseError) {
        return target === (user.username || '');
    }
    return false;
}

function emptyReactionCounts() {
    return { like: 0, heart: 0, sad: 0 };
}

function createAnnouncementsService({ db, announcementsBroadcast }) {
    const {
        announcement,
        announcementRead,
        announcementComment,
        announcementReaction,
        appUser,
    } = db.prisma;

    async function getReactionCounts(announcementId = null) {
        const rows = await announcementReaction.groupBy({
            by: ['announcementId', 'reaction'],
            where: announcementId ? { announcementId } : undefined,
            _count: { reaction: true },
        });

        const reactionMap = {};
        rows.forEach((row) => {
            if (!reactionMap[row.announcementId]) reactionMap[row.announcementId] = emptyReactionCounts();
            if (reactionMap[row.announcementId][row.reaction] !== undefined) {
                reactionMap[row.announcementId][row.reaction] = row._count.reaction;
            }
        });
        return reactionMap;
    }

    function getTargets(input, callback) {
        appUser.findMany({
            orderBy: { username: 'asc' },
            select: { id: true, username: true, avatar: true },
        }).then((rows) => {
            callback(null, serviceResult(rows));
        }).catch((error) => {
            console.error('Error fetching targets:', error.message);
            callback(serviceError(500, 'Błąd bazy danych', null, error));
        });
    }

    async function createAnnouncement(input, callback) {
        const user = input.session?.user;
        if (!canManageAnnouncements(user)) {
            return callback(serviceError(403, 'Brak uprawnień do dodania ogłoszenia'));
        }

        const { title, content, targets } = input.body;
        if (!title || !content) {
            return callback(serviceError(400, 'Tytuł i treść są wymagane'));
        }

        const targetValue = targets && Array.isArray(targets) && targets.length > 0
            ? JSON.stringify(targets)
            : 'all';

        try {
            const userId = Number(user.id);
            const created = await db.prisma.$transaction(async (tx) => {
                const newAnnouncement = await tx.announcement.create({
                    data: {
                        title,
                        content,
                        target: targetValue,
                        createdBy: userId,
                    },
                    include: {
                        author: { select: { username: true } },
                    },
                });

                await tx.announcementRead.upsert({
                    where: {
                        announcementId_userId: {
                            announcementId: newAnnouncement.id,
                            userId,
                        },
                    },
                    create: {
                        announcementId: newAnnouncement.id,
                        userId,
                    },
                    update: {},
                });

                return newAnnouncement;
            });

            announcementsBroadcast.broadcastNewAnnouncement({
                ...toAnnouncementRow(created),
                is_read: 0,
            });
            callback(null, serviceResult({ success: true, id: created.id }, 201));
        } catch (error) {
            console.error('Error creating announcement:', error.message);
            callback(serviceError(500, 'Błąd bazy danych', null, error));
        }
    }

    async function updateAnnouncement(input, callback) {
        const user = input.session?.user;
        if (!canManageAnnouncements(user)) {
            return callback(serviceError(403, 'Brak uprawnień do edycji ogłoszenia'));
        }

        const announcementId = Number(input.params.id);
        const { title, content, targets } = input.body;
        if (!title || !content) {
            return callback(serviceError(400, 'Tytuł i treść są wymagane'));
        }

        const targetValue = targets && Array.isArray(targets) && targets.length > 0
            ? JSON.stringify(targets)
            : 'all';

        try {
            await announcement.update({
                where: { id: announcementId },
                data: { title, content, target: targetValue },
            });
            callback(null, serviceResult({ success: true }));
        } catch (error) {
            console.error('Error updating announcement:', error.message);
            callback(serviceError(500, 'Błąd bazy danych', null, error));
        }
    }

    async function getAnnouncements(input, callback) {
        const user = input.session.user;
        const userId = Number(user.id);

        try {
            const [announcements, reactions, userReactions, comments] = await Promise.all([
                announcement.findMany({
                    include: {
                        author: { select: { username: true } },
                        reads: {
                            where: { userId },
                            select: { userId: true },
                        },
                    },
                    orderBy: { createdAt: 'desc' },
                }),
                getReactionCounts(),
                announcementReaction.findMany({
                    where: { userId },
                    select: { announcementId: true, reaction: true },
                }),
                announcementComment.findMany({
                    include: {
                        user: { select: { username: true } },
                    },
                    orderBy: { createdAt: 'asc' },
                }),
            ]);

            const userReactionMap = {};
            userReactions.forEach((reactionRow) => {
                userReactionMap[reactionRow.announcementId] = reactionRow.reaction;
            });

            const commentsMap = {};
            comments.forEach((comment) => {
                if (!commentsMap[comment.announcementId]) commentsMap[comment.announcementId] = [];
                commentsMap[comment.announcementId].push(toCommentRow(comment));
            });

            const rows = announcements
                .filter((item) => isAnnouncementVisibleForUser(item, user))
                .map((item) => {
                    const row = toAnnouncementRow(item, {
                        is_read: item.reads.length > 0 ? 1 : 0,
                    });
                    row.reactions = reactions[item.id] || emptyReactionCounts();
                    row.user_reaction = userReactionMap[item.id] || null;
                    row.comments = commentsMap[item.id] || [];
                    row.comments_count = row.comments.length;
                    return row;
                });

            callback(null, serviceResult(rows));
        } catch (error) {
            console.error('Error fetching announcements:', error.message);
            callback(serviceError(500, 'Błąd bazy danych', null, error));
        }
    }

    async function getVisibleUnreadRows(user) {
        const userId = Number(user.id);
        const rows = await announcement.findMany({
            where: {
                reads: {
                    none: { userId },
                },
            },
            include: {
                author: { select: { username: true } },
            },
            orderBy: { createdAt: 'desc' },
        });
        return rows.filter((item) => isAnnouncementVisibleForUser(item, user));
    }

    async function getUnreadCount(input, callback) {
        const user = input.session.user;

        try {
            const rows = await getVisibleUnreadRows(user);
            callback(null, serviceResult({ count: rows.length }));
        } catch (error) {
            callback(serviceError(500, 'Błąd bazy danych', null, error));
        }
    }

    async function getUnreadAnnouncements(input, callback) {
        const user = input.session.user;

        try {
            const rows = await getVisibleUnreadRows(user);
            callback(null, serviceResult(rows.map((item) => toAnnouncementRow(item))));
        } catch (error) {
            console.error('Error fetching unread announcements:', error.message);
            callback(serviceError(500, 'Błąd bazy danych', null, error));
        }
    }

    async function markAllAsRead(input, callback) {
        const user = input.session.user;
        const userId = Number(user.id);

        try {
            const rows = await getVisibleUnreadRows(user);
            if (rows.length === 0) {
                return callback(null, serviceResult({ success: true, marked: 0 }));
            }

            await db.prisma.$transaction(
                rows.map((item) =>
                    announcementRead.upsert({
                        where: {
                            announcementId_userId: {
                                announcementId: item.id,
                                userId,
                            },
                        },
                        create: {
                            announcementId: item.id,
                            userId,
                        },
                        update: {},
                    }),
                ),
            );

            callback(null, serviceResult({ success: true, marked: rows.length }));
        } catch (error) {
            console.error('Error marking all announcements as read:', error.message);
            callback(serviceError(500, 'Błąd bazy danych', null, error));
        }
    }

    async function markAsRead(input, callback) {
        const userId = Number(input.session.user.id);
        const announcementId = Number(input.params.id);

        try {
            await announcementRead.upsert({
                where: {
                    announcementId_userId: { announcementId, userId },
                },
                create: { announcementId, userId },
                update: {},
            });
            callback(null, serviceResult({ success: true }));
        } catch (error) {
            console.error('Error marking announcement as read:', error.message);
            callback(serviceError(500, 'Błąd bazy danych', null, error));
        }
    }

    async function addComment(input, callback) {
        const userId = Number(input.session.user.id);
        const announcementId = Number(input.params.id);
        const comment = typeof input.body.comment === 'string' ? input.body.comment.trim() : '';
        const parentRaw = input.body.parentCommentId;
        const parentCommentId = parentRaw !== undefined && parentRaw !== null && parentRaw !== ''
            ? parseInt(parentRaw, 10)
            : null;

        if (!comment) return callback(serviceError(400, 'Komentarz jest wymagany'));
        if (comment.length > 1000) return callback(serviceError(400, 'Komentarz jest zbyt długi'));
        if (parentCommentId !== null && Number.isNaN(parentCommentId)) {
            return callback(serviceError(400, 'Nieprawidłowy komentarz nadrzędny'));
        }

        try {
            if (parentCommentId !== null) {
                const parent = await announcementComment.findFirst({
                    where: { id: parentCommentId, announcementId },
                    select: { id: true },
                });
                if (!parent) return callback(serviceError(400, 'Komentarz nadrzędny nie istnieje'));
            }

            const created = await announcementComment.create({
                data: {
                    announcementId,
                    userId,
                    comment,
                    parentCommentId,
                },
                include: {
                    user: { select: { username: true } },
                },
            });

            const payload = {
                announcementId: created.announcementId,
                comment: toCommentRow(created),
            };
            announcementsBroadcast.broadcastCommentAdded(payload);
            callback(null, serviceResult({ success: true, comment: payload.comment }, 201));
        } catch (error) {
            console.error('Error adding announcement comment:', error.message);
            callback(serviceError(500, 'Błąd bazy danych', null, error));
        }
    }

    async function toggleReaction(input, callback) {
        const userId = Number(input.session.user.id);
        const announcementId = Number(input.params.id);
        const reaction = typeof input.body.reaction === 'string' ? input.body.reaction.trim().toLowerCase() : '';
        const allowed = ['like', 'heart', 'sad'];

        if (!allowed.includes(reaction)) return callback(serviceError(400, 'Nieprawidłowa reakcja'));

        try {
            const current = await announcementReaction.findUnique({
                where: {
                    announcementId_userId: { announcementId, userId },
                },
                select: { reaction: true },
            });

            const toggleOff = current?.reaction === reaction;
            let userReaction = reaction;

            if (toggleOff) {
                await announcementReaction.delete({
                    where: {
                        announcementId_userId: { announcementId, userId },
                    },
                });
                userReaction = null;
            } else {
                await announcementReaction.upsert({
                    where: {
                        announcementId_userId: { announcementId, userId },
                    },
                    create: { announcementId, userId, reaction },
                    update: { reaction, createdAt: new Date() },
                });
            }

            const reactionMap = await getReactionCounts(announcementId);
            const reactionCounts = reactionMap[announcementId] || emptyReactionCounts();
            announcementsBroadcast.broadcastReactionUpdated({
                announcementId,
                reactions: reactionCounts,
                user_id: userId,
                user_reaction: userReaction,
            });
            callback(null, serviceResult({
                success: true,
                reactions: reactionCounts,
                user_reaction: userReaction,
            }));
        } catch (error) {
            console.error('Error saving reaction:', error.message);
            callback(serviceError(500, 'Błąd bazy danych', null, error));
        }
    }

    async function deleteAnnouncement(input, callback) {
        const announcementId = Number(input.params.id);

        try {
            await announcement.deleteMany({ where: { id: announcementId } });
            announcementsBroadcast.broadcastAnnouncementDeleted(announcementId);
            callback(null, serviceResult({ success: true }));
        } catch (error) {
            console.error('Error deleting announcement:', error.message);
            callback(serviceError(500, 'Błąd bazy danych', null, error));
        }
    }

    async function getAnnouncementStats(input, callback) {
        const announcementId = Number(input.params.id);

        try {
            const users = await appUser.findMany({
                include: {
                    announcementReads: {
                        where: { announcementId },
                        select: { readAt: true },
                    },
                },
                orderBy: { username: 'asc' },
            });

            const rows = users
                .map((user) => {
                    const read = user.announcementReads[0] || null;
                    return {
                        username: user.username,
                        department: user.department,
                        is_read: read ? 1 : 0,
                        read_at: read?.readAt || null,
                    };
                })
                .sort((first, second) => second.is_read - first.is_read || first.username.localeCompare(second.username));

            callback(null, serviceResult(rows));
        } catch (error) {
            console.error('Error fetching announcement stats:', error.message);
            callback(serviceError(500, 'Błąd bazy danych', null, error));
        }
    }

    return {
        addComment,
        createAnnouncement,
        deleteAnnouncement,
        getAnnouncementStats,
        getAnnouncements,
        getTargets,
        getUnreadAnnouncements,
        getUnreadCount,
        markAllAsRead,
        markAsRead,
        toggleReaction,
        updateAnnouncement,
    };
}

module.exports = createAnnouncementsService;
