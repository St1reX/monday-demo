const createDepartmentNotificationsController = require('../controllers/department-notifications.controller');
const createDepartmentNotificationsService = require('../services/department-notifications.service');

function setupDepartmentNotificationsRoutes(app, { db, requireAuth }) {
    const departmentNotificationsService = createDepartmentNotificationsService({ db });
    const controller = createDepartmentNotificationsController({ departmentNotificationsService });

    app.get('/api/laser/unread-count', requireAuth, controller.getLaserUnreadCount);
    app.get('/api/departments/notifications', requireAuth, controller.getNotifications);
    app.get(
        '/api/departments/:dept/notifications-detail',
        requireAuth,
        controller.getNotificationDetails,
    );
    app.post('/api/departments/:dept/read', requireAuth, controller.markAsRead);
}

module.exports = setupDepartmentNotificationsRoutes;
