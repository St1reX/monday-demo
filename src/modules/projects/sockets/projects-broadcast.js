const { broadcastToPages } = require('../../../shared/sockets/broadcast-helpers');

const PROJECTS_UPDATE_PAGES = [
    'projects',
    'admin-projects',
    'tickets-widget',
    'auth-widget',
];

function createProjectsBroadcast({ io }) {
    function emitProjectEvent(eventName, payload) {
        broadcastToPages(io, PROJECTS_UPDATE_PAGES, eventName, payload);
    }

    function broadcastTaskCreated(taskId, createdBy) {
        emitProjectEvent('projects_task_created', { taskId, createdBy });
    }

    function broadcastTaskUpdated(taskId, updatedBy) {
        emitProjectEvent('projects_task_updated', { taskId, updatedBy });
    }

    function broadcastTaskDeleted(taskId, deletedBy) {
        emitProjectEvent('projects_task_deleted', { taskId, deletedBy });
    }

    function broadcastTaskComment(taskId, userId, commentId) {
        emitProjectEvent('projects_task_comment', { taskId, userId, commentId });
    }

    function broadcastTaskAssigned(taskId, assigneeId, assignedBy) {
        emitProjectEvent('projects_task_assigned', { taskId, assigneeId, assignedBy });
    }

    return {
        broadcastTaskAssigned,
        broadcastTaskComment,
        broadcastTaskCreated,
        broadcastTaskDeleted,
        broadcastTaskUpdated,
    };
}

module.exports = createProjectsBroadcast;
