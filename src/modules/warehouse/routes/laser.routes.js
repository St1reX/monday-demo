const createLaserController = require('../controllers/laser.controller');
const createLaserService = require('../services/laser.service');

function setupLaserRoutes(app, { db, getData, saveData, requireAuth, ordersBroadcast }) {
    const laserService = createLaserService({ db, getData, saveData, ordersBroadcast });
    const controller = createLaserController({ laserService });

    app.get('/api/laser/types', requireAuth, controller.getLasers);
    app.get('/api/laser/statuses', requireAuth, controller.getLaserStatuses);
    app.get('/api/laser/orders', requireAuth, controller.getLaserOrders);
    app.post('/api/laser/update-status', requireAuth, controller.updateLaserStatus);
    app.get('/api/laser/history', requireAuth, controller.getLaserHistory);
}

module.exports = setupLaserRoutes;
