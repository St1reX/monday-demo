const createUserSettingsController = require('../controllers/user-settings.controller');
const createUserSettingsService = require('../services/user-settings.service');

function setupUserSettingsRoutes(app, { db, requireAuth }) {
    const userSettingsService = createUserSettingsService({ db });
    const controller = createUserSettingsController({ userSettingsService });

    app.get('/api/user/settings', requireAuth, controller.getSettings);
    app.post('/api/user/settings', requireAuth, controller.saveSetting);
}

module.exports = setupUserSettingsRoutes;
