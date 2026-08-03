const createProjectTasksController = require('../controllers/project-tasks.controller');
const createProjectTasksService = require('../services/project-tasks.service');

function setupProjectTasksRoutes(app, { db, requireAuth, projectsBroadcast, uploadTaskCommentImage }) {
    const projectTasksService = createProjectTasksService({ db, projectsBroadcast });
    const controller = createProjectTasksController({ projectTasksService, uploadTaskCommentImage });

    app.get('/api/projects/tasks', requireAuth, controller.getTasks);
    app.get('/api/projects/task-statuses', requireAuth, controller.listStatuses);
    app.get('/api/projects/tasks/unread-counts', requireAuth, controller.getUnreadCounts);
    app.get('/api/projects/tasks/:id', requireAuth, controller.getTask);
    app.post('/api/projects/tasks', requireAuth, controller.createTask);
    app.put('/api/projects/tasks/:id', requireAuth, controller.updateTask);
    app.delete('/api/projects/tasks/:id', requireAuth, controller.deleteTask);
    app.post('/api/projects/tasks/:id/comments', requireAuth, controller.addComment);
    app.get('/api/projects/tasks/:id/comments', requireAuth, controller.getComments);
    app.delete('/api/projects/tasks/:taskId/comments/:commentId', requireAuth, controller.deleteComment);
    app.post('/api/projects/tasks/:id/assign', requireAuth, controller.assignUser);
    app.delete('/api/projects/tasks/:id/assign/:userId', requireAuth, controller.unassignUser);
    app.get('/api/projects/tasks/:id/activity', requireAuth, controller.getActivity);
    app.get('/api/projects/my-tasks/count', requireAuth, controller.getMyTasksCount);
    app.post('/api/projects/tasks/:id/read', requireAuth, controller.markTaskAsRead);
    app.get('/api/projects/unread-total', requireAuth, controller.getUnreadTotal);
}

module.exports = setupProjectTasksRoutes;
