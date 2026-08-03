const createDriverApiController = require('../controllers/driver-api.controller');
const createDriverApiAuthService = require('../services/driver-api-auth.service');
const createDriverApiService = require('../services/driver-api.service');

function setupDriverApiRoutes(app, {
    baseDir,
    db,
    ordersBroadcast,
    requireAuth,
    warehouseBroadcast,
}) {
    const driverApiAuthService = createDriverApiAuthService({ baseDir });
    const driverApiService = createDriverApiService({
        db,
        ordersBroadcast,
        warehouseBroadcast,
    });
    const driverApiController = createDriverApiController({
        apiAuthService: driverApiAuthService,
        driverApiService,
    });

    app.get('/admin/driver-api-keys', requireAuth, driverApiController.getApiKeys);
    app.post('/admin/regenerate-driver-api-key', requireAuth, driverApiController.regenerateApiKey);
    app.get('/admin/driver-api-logs', requireAuth, driverApiController.getApiLogs);

    app.get(
        '/api/monday/driver/jobs/active',
        driverApiController.authenticate,
        requireAuth,
        driverApiController.listActiveJobs,
    );
    app.get(
        '/api/monday/driver/pallets/:palletId',
        driverApiController.authenticate,
        requireAuth,
        driverApiController.getPalletDetails,
    );
    app.post(
        '/api/monday/driver/pallets/:palletId/pickup',
        driverApiController.authenticate,
        requireAuth,
        driverApiController.pickupPallet,
    );
    app.post(
        '/api/monday/driver/pallets/:palletId/deliver',
        driverApiController.authenticate,
        requireAuth,
        driverApiController.deliverPallet,
    );

    return driverApiAuthService.initialize();
}

module.exports = setupDriverApiRoutes;
