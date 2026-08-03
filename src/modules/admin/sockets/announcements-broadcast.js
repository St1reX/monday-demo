const { broadcastToPages } = require('../../../shared/sockets/broadcast-helpers');

const ANNOUNCEMENT_LIST_PAGES = [
    'auth-widget',
];
const ANNOUNCEMENT_DETAIL_PAGES = [
    'admin-announcements',
    'announcements-page',
];

function createAnnouncementsBroadcast({ io }) {
    function broadcastNewAnnouncement(announcement) {
        broadcastToPages(io, ANNOUNCEMENT_LIST_PAGES, 'new_announcement', announcement);
    }

    function broadcastCommentAdded(payload) {
        broadcastToPages(io, ANNOUNCEMENT_DETAIL_PAGES, 'announcement_comment_added', payload);
    }

    function broadcastReactionUpdated(payload) {
        broadcastToPages(io, ANNOUNCEMENT_DETAIL_PAGES, 'announcement_reaction_updated', payload);
    }

    function broadcastAnnouncementDeleted(announcementId) {
        broadcastToPages(io, ANNOUNCEMENT_LIST_PAGES, 'announcement_deleted', { id: announcementId });
    }

    return {
        broadcastAnnouncementDeleted,
        broadcastCommentAdded,
        broadcastNewAnnouncement,
        broadcastReactionUpdated,
    };
}

module.exports = createAnnouncementsBroadcast;
