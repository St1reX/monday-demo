const createAnnouncementsController = require('../controllers/announcements.controller');
const createAnnouncementsService = require('../services/announcements.service');

function setupAnnouncementsRoutes(app, { db, announcementsBroadcast }) {
    const announcementsService = createAnnouncementsService({ db, announcementsBroadcast });
    const controller = createAnnouncementsController({ announcementsService });

    app.get('/api/announcements/targets', controller.getTargets);
    app.post('/api/announcements', controller.createAnnouncement);
    app.put('/api/announcements/:id', controller.updateAnnouncement);
    app.get('/api/announcements', controller.getAnnouncements);
    app.get('/api/announcements/unread-count', controller.getUnreadCount);
    app.get('/api/announcements/unread', controller.getUnreadAnnouncements);
    app.post('/api/announcements/read-all', controller.markAllAsRead);
    app.post('/api/announcements/:id/read', controller.markAsRead);
    app.post('/api/announcements/:id/comments', controller.addComment);
    app.post('/api/announcements/:id/reactions', controller.toggleReaction);
    app.delete('/api/announcements/:id', controller.deleteAnnouncement);
    app.get('/api/announcements/:id/stats', controller.getAnnouncementStats);
}

module.exports = setupAnnouncementsRoutes;
