const createAdminChatController = require('../controllers/admin-chat.controller');

function setupAdminChatRoutes(app, { chatManager }) {
    const controller = createAdminChatController({ chatManager });

    if (chatManager) {
        app.get('/chat/read-position/:ip', controller.getReadPosition);
        app.get('/admin/chat/groups', controller.getGroups);
        app.post('/admin/chat/groups', controller.createGroup);
        app.put('/admin/chat/groups/:id', controller.updateGroup);
        app.delete('/admin/chat/groups/:id', controller.deleteGroup);
        app.get('/admin/chat/history/:type/:id', controller.getHistory);
        app.post('/admin/chat/clear/:type/:id', controller.clearHistory);
    }
}

module.exports = setupAdminChatRoutes;
