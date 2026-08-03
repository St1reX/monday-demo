const { sendResult } = require('./response');

function sendServiceResult(res, error, result) {
    if (error) return sendResult(res, error);
    return res.status(result?.status || 200).json(result?.body ?? result);
}

function createAnnouncementsController({ announcementsService }) {
    function handler(method) {
        return (req, res) => {
            const input = { body: req.body, params: req.params, query: req.query, session: { user: req.session.user } };
            announcementsService[method](input, (error, result) => sendServiceResult(res, error, result));
        };
    }
    return {
        addComment: handler('addComment'),
        createAnnouncement: handler('createAnnouncement'),
        deleteAnnouncement: handler('deleteAnnouncement'),
        getAnnouncements: handler('getAnnouncements'),
        getAnnouncementStats: handler('getAnnouncementStats'),
        getTargets: handler('getTargets'),
        getUnreadAnnouncements: handler('getUnreadAnnouncements'),
        getUnreadCount: handler('getUnreadCount'),
        markAllAsRead: handler('markAllAsRead'),
        markAsRead: handler('markAsRead'),
        toggleReaction: handler('toggleReaction'),
        updateAnnouncement: handler('updateAnnouncement'),
    };
}

module.exports = createAnnouncementsController;
