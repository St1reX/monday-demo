const { requirePrivilege } = require('../../permissions/permission.middleware');
const createBrakiApiController = require('../controllers/braki-api.controller');
const createBrakiApiService = require('../services/braki-api.service');

function setupBrakiApiRoutes(
    app,
    {
        db,
        brakiBroadcast,
        baseDir,
        printJobsService,
        requireAuth,
    },
) {
    const brakiApiService = createBrakiApiService({
        db,
        brakiBroadcast,
        baseDir,
        printJobsService,
    });
    const controller = createBrakiApiController({ brakiApiService });

    const currentUserDepartment = (req) =>
        req.query?.dept ||
        req.query?.department ||
        req.body?.dept ||
        req.body?.department ||
        req.session?.user?.access?.departments?.[0]?.departmentSlug ||
        'progi';
    const shortagesWrite = requirePrivilege('shortages', {
        level: 'write',
        department: currentUserDepartment,
    });
    const shortagesManage = requirePrivilege('shortages', { level: 'manage' });
    const addShortageHandlers = [
        controller.authenticateApiKeyFromQuery,
        requireAuth,
        shortagesWrite,
        controller.addShortage,
    ];

    app.get('/api/braki/add-shortage', addShortageHandlers);
    app.head('/api/braki/add-shortage', addShortageHandlers);
    app.get('/api/braki-orders', controller.getBrakiOrders);
    app.post('/api/braki-orders', requireAuth, controller.addBrakiOrder);
    app.patch('/api/braki-orders/:id', requireAuth, controller.patchBrakiOrder);
    app.patch('/api/braki-orders/:id/department', requireAuth, controller.moveBrakiOrderDepartment);
    app.get('/admin/braki-api-keys', requireAuth, shortagesManage, controller.getApiKeys);
    app.post(
        '/admin/regenerate-braki-api-key',
        requireAuth,
        shortagesManage,
        controller.regenerateApiKey,
    );
    app.get('/admin/braki-api-logs', requireAuth, shortagesManage, controller.getApiLogs);

    return brakiApiService.initialize();
}

module.exports = setupBrakiApiRoutes;
