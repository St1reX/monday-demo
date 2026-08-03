function createDepartmentNotificationsController({ departmentNotificationsService }) {
    function sendResult(res, error, result) {
        if (error) return res.status(error.status || 500).json({ error: error.message });
        res.json(result);
    }

    function getLaserUnreadCount(req, res) {
        departmentNotificationsService.getLaserUnreadCount(
            req.session.user.id,
            (error, result) => sendResult(res, error, result),
        );
    }

    function getNotifications(req, res) {
        departmentNotificationsService.getNotifications(req.session.user, (error, result) =>
            sendResult(res, error, result),
        );
    }

    function getNotificationDetails(req, res) {
        departmentNotificationsService.getNotificationDetails(
            req.session.user,
            req.params.dept,
            (error, result) => sendResult(res, error, result),
        );
    }

    function markAsRead(req, res) {
        departmentNotificationsService.markAsRead(
            req.session.user.id,
            req.params.dept,
            req.body.type || 'all',
            (error, result) => sendResult(res, error, result),
        );
    }

    return { getLaserUnreadCount, getNotificationDetails, getNotifications, markAsRead };
}

module.exports = createDepartmentNotificationsController;
