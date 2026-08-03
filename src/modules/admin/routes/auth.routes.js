const createAuthController = require('../controllers/auth.controller');
const createAuthService = require('../services/auth.service');
const createAvatarUpload = require('../uploads/avatar.uploads');

function setupAuthRoutes(app, db) {
    const authService = createAuthService({ db });
    const controller = createAuthController({ authService, uploadAvatar: createAvatarUpload() });

    app.post('/api/auth/register', controller.register);
    app.post('/api/auth/change-password', controller.changePassword);
    app.post('/api/auth/upload-avatar', controller.uploadAvatar.single('avatar'), controller.uploadAvatarImage);
    app.post('/api/auth/login', controller.login);
    app.post('/api/auth/demo-admin-login', controller.demoAdminLogin);
    app.post('/api/auth/logout', controller.logout);
    app.get('/api/auth/me', controller.getCurrentUser);
    app.get('/api/my-identity', controller.getIdentity);
    app.get('/api/auth/users', controller.getUsers);
    app.get('/api/admin/access-options', controller.getAccessOptionsForAdmin);
    app.get('/api/admin/users', controller.getAdminUsers);
    app.post('/api/admin/users/:id', controller.updateAdminUser);
    app.post('/api/admin/users/:id/password', controller.changeAdminUserPassword);
    app.post('/api/admin/users', controller.createAdminUser);
    app.delete('/api/admin/users/:id', controller.deleteAdminUser);
}

module.exports = { setupAuthRoutes };
