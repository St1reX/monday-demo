const crypto = require('crypto');
const { hasUserModuleAccess } = require('../../permissions/access.service');
const { PROJECT_TASK_STATUS } = require('../../../shared/constants/statuses.constants');
const {
    STATUS_SCOPE,
    createWorkflowStatusesService,
} = require('../../statuses/workflow-statuses.service');

function createServiceError(code, message, cause) {
    const error = new Error(message);
    error.code = code;
    error.cause = cause;
    return error;
}

function createProjectTasksService({ db, projectsBroadcast }) {
    const prisma = db.prisma;
    const workflowStatusesService = createWorkflowStatusesService({ db });

    function databaseError(error) {
        return createServiceError('DATABASE', 'Database error', error);
    }

    function createTaskId() {
        return `task_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    }

    function createEpochDate() {
        return new Date(0);
    }

    async function resolveTaskStatus(status, { useDefault = false } = {}) {
        return workflowStatusesService.resolveStatus(
            prisma,
            STATUS_SCOPE.PROJECT_TASK,
            status,
            { defaultCode: useDefault ? PROJECT_TASK_STATUS.TODO : null },
        );
    }

    function toTaskRow(task, extras = {}) {
        return {
            id: task.id,
            title: task.title,
            description: task.description,
            category_id: task.categoryId,
            status: task.status,
            priority: task.priority,
            is_ticket: task.isTicket,
            created_by: task.createdBy,
            created_at: task.createdAt,
            updated_at: task.updatedAt,
            category_name: task.category?.name || null,
            category_icon: task.category?.icon || null,
            creator_name: task.creator?.username || null,
            ...extras,
        };
    }

    function toAssigneeListItem(assignee) {
        return {
            id: assignee.userId,
            username: assignee.user?.username || null,
            avatar: assignee.user?.avatar || null,
        };
    }

    function toAssigneeRow(assignee) {
        return {
            user_id: assignee.userId,
            assigned_at: assignee.assignedAt,
            username: assignee.user?.username || null,
            avatar: assignee.user?.avatar || null,
        };
    }

    function toCommentRow(comment) {
        return {
            id: comment.id,
            task_id: comment.taskId,
            user_id: comment.userId,
            comment: comment.comment,
            image: comment.image,
            created_at: comment.createdAt,
            username: comment.user?.username || null,
            avatar: comment.user?.avatar || null,
        };
    }

    function toActivityRow(activity) {
        return {
            id: activity.id,
            task_id: activity.taskId,
            user_id: activity.userId,
            action: activity.action,
            details: activity.details,
            created_at: activity.createdAt,
            username: activity.user?.username || null,
        };
    }

    function canUserAccessTask(user, task) {
        if (hasUserModuleAccess(user, 'projects', 'manage')) return true;
        if (String(task.created_by) === String(user.id)) return true;
        return (task.assignees || []).some(
            (assignee) => String(assignee.user_id || assignee.id) === String(user.id),
        );
    }

    function canUserManageTask(user, task) {
        return hasUserModuleAccess(user, 'projects', 'manage') || String(task.created_by) === String(user.id);
    }

    async function findTaskAccess(taskId) {
        const task = await prisma.projectTask.findUnique({
            where: { id: taskId },
            include: {
                assignees: {
                    include: {
                        user: { select: { username: true, avatar: true } },
                    },
                },
            },
        });
        if (!task) return null;
        return toTaskRow(task, {
            assignees: task.assignees.map(toAssigneeRow),
        });
    }

    function createRecentTaskVisibilityWhere() {
        const sevenDaysAgo = new Date();
        sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

        return {
            OR: [
                { status: { not: PROJECT_TASK_STATUS.DONE } },
                { updatedAt: { gte: sevenDaysAgo } },
            ],
        };
    }

    function createAccessibleTasksWhere(userId) {
        const numericUserId = Number(userId);
        return {
            AND: [
                {
                    OR: [
                        { createdBy: numericUserId },
                        { assignees: { some: { userId: numericUserId } } },
                    ],
                },
                createRecentTaskVisibilityWhere(),
            ],
        };
    }

    function getTaskAccess(taskId, user, callback) {
        findTaskAccess(taskId).then((task) => {
            if (!task) return callback(createServiceError('NOT_FOUND', 'Task not found'));
            if (!canUserAccessTask(user, task)) {
                return callback(createServiceError('FORBIDDEN', 'Forbidden'));
            }
            callback(null, task);
        }).catch((error) => callback(databaseError(error)));
    }

    function getTaskManagementAccess(taskId, user, callback) {
        getTaskAccess(taskId, user, (error, task) => {
            if (error) return callback(error);
            if (!canUserManageTask(user, task)) {
                return callback(createServiceError('FORBIDDEN', 'Forbidden'));
            }
            callback(null, task);
        });
    }

    function getTasks(userId, { category, status }, callback) {
        const where = createAccessibleTasksWhere(userId);

        if (category && category !== 'all') where.categoryId = category;
        if (status && status !== 'all') where.status = status;

        prisma.projectTask.findMany({
            where,
            include: {
                assignees: {
                    include: {
                        user: { select: { username: true, avatar: true } },
                    },
                },
                category: { select: { name: true, icon: true } },
                creator: { select: { username: true } },
            },
            orderBy: { createdAt: 'desc' },
        }).then((tasks) => {
            callback(null, tasks.map((task) => toTaskRow(task, {
                assignees: task.assignees.map(toAssigneeListItem),
            })));
        }).catch((error) => {
            console.error('Error fetching tasks:', error);
            callback(databaseError(error));
        });
    }

    function listStatuses(callback) {
        workflowStatusesService.listStatuses({ scope: STATUS_SCOPE.PROJECT_TASK })
            .then((statuses) => callback(null, statuses))
            .catch((error) => callback(databaseError(error)));
    }

    async function countUnreadForTask(taskId, userId, lastReadAt) {
        const [activityCount, commentsCount] = await Promise.all([
            prisma.projectActivityLog.count({
                where: {
                    taskId,
                    userId: { not: Number(userId) },
                    action: { not: 'commented' },
                    createdAt: { gt: lastReadAt },
                },
            }),
            prisma.projectComment.count({
                where: {
                    taskId,
                    userId: { not: Number(userId) },
                    createdAt: { gt: lastReadAt },
                },
            }),
        ]);
        return activityCount + commentsCount;
    }

    async function getUserAccessibleTaskIds(userId) {
        const tasks = await prisma.projectTask.findMany({
            where: createAccessibleTasksWhere(userId),
            select: { id: true },
        });
        return tasks.map((task) => task.id);
    }

    async function getUnreadCountsAsync(userId) {
        const numericUserId = Number(userId);
        const taskIds = await getUserAccessibleTaskIds(numericUserId);
        if (taskIds.length === 0) return {};

        const reads = await prisma.projectTaskRead.findMany({
            where: {
                userId: numericUserId,
                taskId: { in: taskIds },
            },
            select: { taskId: true, lastReadAt: true },
        });
        const readMap = new Map(reads.map((read) => [read.taskId, read.lastReadAt]));

        const result = {};
        await Promise.all(taskIds.map(async (taskId) => {
            const total = await countUnreadForTask(taskId, numericUserId, readMap.get(taskId) || createEpochDate());
            if (total > 0) result[taskId] = total;
        }));
        return result;
    }

    function getUnreadCounts(userId, callback) {
        getUnreadCountsAsync(userId)
            .then((result) => callback(null, result))
            .catch((error) => {
                console.error('Error fetching user tasks:', error);
                callback(databaseError(error));
            });
    }

    function getTask(taskId, user, callback) {
        prisma.projectTask.findUnique({
            where: { id: taskId },
            include: {
                category: { select: { name: true, icon: true } },
                creator: { select: { username: true } },
                assignees: {
                    include: {
                        user: { select: { username: true, avatar: true } },
                    },
                },
                comments: {
                    include: {
                        user: { select: { username: true, avatar: true } },
                    },
                    orderBy: { createdAt: 'asc' },
                },
                activity: {
                    include: {
                        user: { select: { username: true } },
                    },
                    orderBy: { createdAt: 'desc' },
                    take: 50,
                },
            },
        }).then((task) => {
            if (!task) return callback(createServiceError('NOT_FOUND', 'Task not found'));

            const row = toTaskRow(task, {
                assignees: task.assignees.map(toAssigneeRow),
                comments: task.comments.map(toCommentRow),
                activity: task.activity.map(toActivityRow),
            });
            if (!canUserAccessTask(user, row)) {
                return callback(createServiceError('FORBIDDEN', 'Forbidden'));
            }
            callback(null, row);
        }).catch((error) => callback(databaseError(error)));
    }

    async function createTask(data, user, callback) {
        const taskId = createTaskId();
        const assigneeIds = Array.isArray(data.assignees)
            ? data.assignees.map((assigneeId) => Number(assigneeId)).filter((assigneeId) => !Number.isNaN(assigneeId))
            : [];

        try {
            await prisma.$transaction(async (tx) => {
                const workflowStatus = await resolveTaskStatus(data.status, { useDefault: true });
                await tx.projectTask.create({
                    data: {
                        id: taskId,
                        title: data.title,
                        description: data.description || '',
                        categoryId: data.category_id || null,
                        status: workflowStatus.code,
                        priority: data.priority || 'medium',
                        isTicket: 0,
                        createdBy: Number(user.id),
                    },
                });
                await tx.projectTaskRead.create({
                    data: { taskId, userId: Number(user.id) },
                });
                if (assigneeIds.length > 0) {
                    await tx.projectAssignee.createMany({
                        data: assigneeIds.map((assigneeId) => ({
                            taskId,
                            userId: assigneeId,
                            assignedBy: Number(user.id),
                        })),
                        skipDuplicates: true,
                    });
                }
                await tx.projectActivityLog.create({
                    data: {
                        taskId,
                        userId: Number(user.id),
                        action: 'created',
                        details: JSON.stringify({ title: data.title }),
                    },
                });
            });

            if (projectsBroadcast) projectsBroadcast.broadcastTaskCreated(taskId, user.id);
            callback(null, { success: true, id: taskId });
        } catch (error) {
            console.error('Error creating task:', error);
            callback(databaseError(error));
        }
    }

    function buildTaskUpdateData(data) {
        const taskData = { updatedAt: new Date() };
        if (data.title !== undefined) taskData.title = data.title;
        if (data.description !== undefined) taskData.description = data.description;
        if (data.category_id !== undefined) taskData.categoryId = data.category_id;
        if (data.priority !== undefined) taskData.priority = data.priority;
        return taskData;
    }

    async function updateTask(taskId, data, user, callback) {
        getTaskAccess(taskId, user, async (accessError, task) => {
            if (accessError) return callback(accessError);
            if (data.assignees !== undefined && !canUserManageTask(user, task)) {
                return callback(createServiceError('FORBIDDEN', 'Forbidden'));
            }

            const taskData = buildTaskUpdateData(data);
            const changes = [];
            if (data.status) changes.push(`status: ${data.status}`);
            if (data.priority) changes.push(`priority: ${data.priority}`);
            if (data.title) changes.push(`title: ${data.title}`);
            const action = data.status && !data.priority && !data.title ? 'status_changed' : 'updated';
            const assigneeIds = Array.isArray(data.assignees)
                ? data.assignees.map((assigneeId) => Number(assigneeId)).filter((assigneeId) => !Number.isNaN(assigneeId))
                : [];

            try {
                if (data.status !== undefined) {
                    const workflowStatus = await resolveTaskStatus(data.status);
                    taskData.status = workflowStatus.code;
                }
                await prisma.$transaction(async (tx) => {
                    await tx.projectTask.update({
                        where: { id: taskId },
                        data: taskData,
                    });
                    await tx.projectActivityLog.create({
                        data: {
                            taskId,
                            userId: Number(user.id),
                            action,
                            details: JSON.stringify({ changes }),
                        },
                    });
                    await tx.projectTaskRead.upsert({
                        where: {
                            taskId_userId: { taskId, userId: Number(user.id) },
                        },
                        create: { taskId, userId: Number(user.id) },
                        update: { lastReadAt: new Date() },
                    });
                    if (data.assignees !== undefined) {
                        await tx.projectAssignee.deleteMany({ where: { taskId } });
                        if (assigneeIds.length > 0) {
                            await tx.projectAssignee.createMany({
                                data: assigneeIds.map((assigneeId) => ({
                                    taskId,
                                    userId: assigneeId,
                                    assignedBy: Number(user.id),
                                })),
                                skipDuplicates: true,
                            });
                        }
                    }
                });

                if (projectsBroadcast) projectsBroadcast.broadcastTaskUpdated(taskId, user.id);
                callback(null, { success: true });
            } catch (error) {
                console.error('Error updating task:', error);
                callback(createServiceError('DATABASE', 'Database error: ' + error.message, error));
            }
        });
    }

    function deleteTask(taskId, user, callback) {
        getTaskManagementAccess(taskId, user, async (accessError) => {
            if (accessError) return callback(accessError);

            try {
                const result = await prisma.projectTask.deleteMany({ where: { id: taskId } });
                if (result.count === 0) return callback(createServiceError('NOT_FOUND', 'Task not found'));
                if (projectsBroadcast) projectsBroadcast.broadcastTaskDeleted(taskId, user.id);
                callback(null, { success: true });
            } catch (error) {
                callback(databaseError(error));
            }
        });
    }

    function addComment(taskId, { comment, imagePath }, user, callback) {
        getTaskAccess(taskId, user, async (accessError, task) => {
            if (accessError) return callback(accessError);

            try {
                const created = await prisma.$transaction(async (tx) => {
                    const newComment = await tx.projectComment.create({
                        data: {
                            taskId,
                            userId: Number(user.id),
                            comment,
                            image: imagePath,
                        },
                        select: { id: true },
                    });
                    await tx.projectActivityLog.create({
                        data: {
                            taskId,
                            userId: Number(user.id),
                            action: 'commented',
                            details: JSON.stringify({ comment: comment.substring(0, 100) }),
                        },
                    });
                    await tx.projectTaskRead.upsert({
                        where: {
                            taskId_userId: { taskId, userId: Number(user.id) },
                        },
                        create: { taskId, userId: Number(user.id) },
                        update: { lastReadAt: new Date() },
                    });
                    return newComment;
                });

                if (projectsBroadcast) projectsBroadcast.broadcastTaskComment(taskId, user.id, created.id);
                callback(null, { success: true, id: created.id });
            } catch (error) {
                callback(databaseError(error));
            }
        });
    }

    function getComments(taskId, user, callback) {
        getTaskAccess(taskId, user, (accessError) => {
            if (accessError) return callback(accessError);

            prisma.projectComment.findMany({
                where: { taskId },
                include: {
                    user: { select: { username: true, avatar: true } },
                },
                orderBy: { createdAt: 'asc' },
            }).then((rows) => {
                callback(null, rows.map(toCommentRow));
            }).catch((error) => callback(databaseError(error)));
        });
    }

    function deleteComment(taskId, commentId, user, callback) {
        getTaskAccess(taskId, user, async (accessError) => {
            if (accessError) return callback(accessError);

            const where = hasUserModuleAccess(user, 'projects', 'manage')
                ? { id: Number(commentId), taskId }
                : { id: Number(commentId), taskId, userId: Number(user.id) };

            try {
                const result = await prisma.projectComment.deleteMany({ where });
                if (result.count === 0) {
                    return callback(createServiceError('NOT_FOUND', 'Comment not found'));
                }
                callback(null, { success: true });
            } catch (error) {
                callback(databaseError(error));
            }
        });
    }

    function assignUser(taskId, assigneeId, assignedBy, callback) {
        getTaskManagementAccess(taskId, assignedBy, async (accessError) => {
            if (accessError) return callback(accessError);

            try {
                await prisma.$transaction(async (tx) => {
                    await tx.projectAssignee.upsert({
                        where: {
                            taskId_userId: { taskId, userId: Number(assigneeId) },
                        },
                        create: {
                            taskId,
                            userId: Number(assigneeId),
                            assignedBy: Number(assignedBy.id),
                        },
                        update: {},
                    });
                    await tx.projectActivityLog.create({
                        data: {
                            taskId,
                            userId: Number(assignedBy.id),
                            action: 'assigned',
                            details: JSON.stringify({ assigneeId }),
                        },
                    });
                });
                if (projectsBroadcast) {
                    projectsBroadcast.broadcastTaskAssigned(taskId, assigneeId, assignedBy.id);
                }
                callback(null, { success: true });
            } catch (error) {
                callback(databaseError(error));
            }
        });
    }

    function unassignUser(taskId, assigneeId, removedBy, callback) {
        getTaskManagementAccess(taskId, removedBy, async (accessError) => {
            if (accessError) return callback(accessError);

            try {
                await prisma.$transaction(async (tx) => {
                    await tx.projectAssignee.deleteMany({
                        where: { taskId, userId: Number(assigneeId) },
                    });
                    await tx.projectActivityLog.create({
                        data: {
                            taskId,
                            userId: Number(removedBy.id),
                            action: 'unassigned',
                            details: JSON.stringify({ assigneeId }),
                        },
                    });
                });
                if (projectsBroadcast) projectsBroadcast.broadcastTaskUpdated(taskId, removedBy.id);
                callback(null, { success: true });
            } catch (error) {
                callback(databaseError(error));
            }
        });
    }

    function getActivity(taskId, user, callback) {
        getTaskAccess(taskId, user, (accessError) => {
            if (accessError) return callback(accessError);

            prisma.projectActivityLog.findMany({
                where: { taskId },
                include: {
                    user: { select: { username: true } },
                },
                orderBy: { createdAt: 'desc' },
                take: 50,
            }).then((rows) => {
                callback(null, rows.map(toActivityRow));
            }).catch((error) => callback(databaseError(error)));
        });
    }

    function getMyTasksCount(userId, callback) {
        prisma.projectTask.count({
            where: {
                status: { not: 'done' },
                assignees: { some: { userId: Number(userId) } },
            },
        }).then((count) => {
            callback(null, { count });
        }).catch((error) => callback(databaseError(error)));
    }

    function markTaskAsRead(taskId, user, callback) {
        getTaskAccess(taskId, user, (accessError) => {
            if (accessError) return callback(accessError);

            prisma.projectTaskRead.upsert({
                where: {
                    taskId_userId: { taskId, userId: Number(user.id) },
                },
                create: { taskId, userId: Number(user.id) },
                update: { lastReadAt: new Date() },
            }).then(() => {
                callback(null, { success: true });
            }).catch((error) => callback(databaseError(error)));
        });
    }

    function getUnreadTotal(userId, callback) {
        getUnreadCountsAsync(userId).then((counts) => {
            callback(null, { count: Object.keys(counts).length });
        }).catch((error) => callback(databaseError(error)));
    }

    return {
        addComment,
        assignUser,
        createTask,
        deleteComment,
        deleteTask,
        getActivity,
        getComments,
        getMyTasksCount,
        getTask,
        getTasks,
        listStatuses,
        getUnreadCounts,
        getUnreadTotal,
        markTaskAsRead,
        unassignUser,
        updateTask,
    };
}

module.exports = createProjectTasksService;
