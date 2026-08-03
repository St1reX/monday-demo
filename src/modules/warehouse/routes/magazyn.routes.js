const setupDriverApiRoutes = require('../../drivers/routes/driver-api.routes');
const createWarehouseExternalApiController = require('../controllers/warehouse-external-api.controller');
const createWarehouseExternalApiAuthService = require('../services/warehouse-external-api-auth.service');
const createWarehouseExternalApiService = require('../services/warehouse-external-api.service');
const createWarehouseOrdersController = require('../controllers/warehouse-orders.controller');
const createWarehouseOrderDistributionService = require('../services/warehouse-order-distribution.service');
const createWarehouseOrdersService = require('../services/warehouse-orders.service');
const createGLSService = require('../services/warehouse-gls-integration.service');

function setupMagazynRoutes(
    app,
    { baseDir, db, ordersBroadcast, warehouseBroadcast, warehouseMailNotifications, requireAuth },
) {
    const distributionService = createWarehouseOrderDistributionService({ db, ordersBroadcast });
    const glsService = createGLSService();
    const warehouseOrdersService = createWarehouseOrdersService({
        baseDir,
        db,
        distributionService,
        ordersBroadcast,
        warehouseBroadcast,
        warehouseMailNotifications,
        glsService,
    });
    const warehouseOrdersController = createWarehouseOrdersController({ warehouseOrdersService });
    const warehouseApiAuthService = createWarehouseExternalApiAuthService({ baseDir });
    const warehouseExternalApiService = createWarehouseExternalApiService({
        baseDir,
        db,
        distributionService,
        ordersBroadcast,
        warehouseBroadcast,
    });
    const warehouseApiController = createWarehouseExternalApiController({
        apiAuthService: warehouseApiAuthService,
        warehouseExternalApiService,
    });
    app.get('/api/public/warehouse-orders/:publicToken', warehouseOrdersController.getPublicOrder);
    app.get('/api/warehouse-orders', requireAuth, warehouseOrdersController.listOrders);
    app.post('/api/warehouse-orders', requireAuth, warehouseOrdersController.createOrder);
    app.post(
        '/api/warehouse-orders/validate-items',
        requireAuth,
        warehouseOrdersController.validateItems,
    );
    app.get(
        '/api/warehouse-orders/statuses',
        requireAuth,
        warehouseOrdersController.getOrderStatuses,
    );
    app.get(
        '/api/warehouse-orders/item-statuses',
        requireAuth,
        warehouseOrdersController.getItemStatuses,
    );
    app.get('/api/warehouse-orders/:id', requireAuth, warehouseOrdersController.getOrder);
    app.get(
        '/api/warehouse-orders/:id/packages',
        requireAuth,
        warehouseOrdersController.listPackages,
    );
    app.post(
        '/api/warehouse-orders/:id/packages',
        requireAuth,
        warehouseOrdersController.createPackage,
    );
    app.patch(
        '/api/warehouse-orders/:id/packages/:packageId',
        requireAuth,
        warehouseOrdersController.updatePackage,
    );
    app.delete(
        '/api/warehouse-orders/:id/packages/:packageId',
        requireAuth,
        warehouseOrdersController.deletePackage,
    );
    app.post(
        '/api/warehouse-orders/:id/packages/:packageId/items',
        requireAuth,
        warehouseOrdersController.addPackageItem,
    );
    app.delete(
        '/api/warehouse-orders/:id/packages/:packageId/items/:itemId',
        requireAuth,
        warehouseOrdersController.removePackageItem,
    );
    app.post(
        '/api/warehouse-orders/:id/packages/:packageId/finish',
        requireAuth,
        warehouseOrdersController.finishPackage,
    );
    app.post(
        '/api/warehouse-orders/:id/packages/:packageId/gls-label',
        requireAuth,
        warehouseOrdersController.generatePackageGlsLabel,
    );
    app.post(
        '/api/warehouse-orders/:id/packages/:packageId/print-label',
        requireAuth,
        warehouseOrdersController.printPackageLabel,
    );
    app.get(
        '/api/warehouse-orders/:id/pallets',
        requireAuth,
        warehouseOrdersController.listPallets,
    );
    app.post(
        '/api/warehouse-orders/:id/pallets',
        requireAuth,
        warehouseOrdersController.createPallet,
    );
    app.patch(
        '/api/warehouse-orders/:id/pallets/:palletId',
        requireAuth,
        warehouseOrdersController.updatePallet,
    );
    app.delete(
        '/api/warehouse-orders/:id/pallets/:palletId',
        requireAuth,
        warehouseOrdersController.deletePallet,
    );
    app.post(
        '/api/warehouse-orders/:id/pallets/:palletId/assign',
        requireAuth,
        warehouseOrdersController.assignPallet,
    );
    app.delete(
        '/api/warehouse-orders/:id/pallets/:palletId/assign/:orderId',
        requireAuth,
        warehouseOrdersController.removePalletAssignment,
    );
    app.post(
        '/api/warehouse-orders/:id/pallets/:palletId/items',
        requireAuth,
        warehouseOrdersController.addPalletItem,
    );
    app.delete(
        '/api/warehouse-orders/:id/pallets/:palletId/items/:itemId',
        requireAuth,
        warehouseOrdersController.removePalletItem,
    );
    app.delete(
        '/api/warehouse-orders/:id/items/:itemId/error',
        requireAuth,
        warehouseOrdersController.deleteErrorItemFromOrder,
    );
    app.post(
        '/api/warehouse-orders/:id/items/:itemId/send-to-department',
        requireAuth,
        warehouseOrdersController.sendErrorItemToDepartment,
    );
    app.post(
        '/api/warehouse-orders/:id/items/:itemId/add-to-warehouse-pallet',
        requireAuth,
        warehouseOrdersController.addErrorItemToWarehousePallet,
    );
    app.post(
        '/api/warehouse-orders/:id/archive',
        requireAuth,
        warehouseOrdersController.archiveOrder,
    );
    app.post(
        '/api/warehouse-orders/:id/restore',
        requireAuth,
        warehouseOrdersController.restoreOrder,
    );
    app.post(
        '/api/warehouse-orders/:id/pallets/transport-weights',
        requireAuth,
        warehouseOrdersController.finalizePalletsForTransport,
    );
    app.post(
        '/api/warehouse-orders/:id/no-pallets/transport-pallets',
        requireAuth,
        warehouseOrdersController.finalizeNoPalletsForTransport,
    );
    app.patch(
        '/api/warehouse-orders/:id/status',
        requireAuth,
        warehouseOrdersController.updateOrderStatus,
    );
    app.patch(
        '/api/warehouse-orders/:id/items/:itemId/status',
        requireAuth,
        warehouseOrdersController.updateItemStatus,
    );

    app.get('/admin/magazyn-api-keys', requireAuth, warehouseApiController.getApiKeys);
    app.post(
        '/admin/regenerate-magazyn-api-key',
        requireAuth,
        warehouseApiController.regenerateApiKey,
    );
    app.get('/admin/magazyn-api-logs', requireAuth, warehouseApiController.getApiLogs);

    app.get(
        '/api/monday/warehouse/orders/ready',
        warehouseApiController.authenticate,
        requireAuth,
        warehouseApiController.listReadyOrders,
    );
    app.post(
        '/api/monday/warehouse/orders/:id/claim',
        warehouseApiController.authenticate,
        requireAuth,
        warehouseApiController.claimOrder,
    );
    app.get(
        '/api/monday/warehouse/orders/:id/details',
        warehouseApiController.authenticate,
        requireAuth,
        warehouseApiController.getOrderDetails,
    );
    app.get(
        '/api/monday/warehouse/orders/:id/claim',
        warehouseApiController.authenticate,
        requireAuth,
        warehouseApiController.claimOrder,
    );
    app.patch(
        '/api/monday/warehouse/orders/:id/items/status',
        warehouseApiController.authenticate,
        requireAuth,
        warehouseApiController.updateItemsStatus,
    );
    app.post(
        '/api/monday/warehouse/orders/:id/items/collected',
        warehouseApiController.authenticate,
        requireAuth,
        warehouseApiController.markItemsCollected,
    );
    app.post(
        '/api/monday/warehouse/orders/:id/items/not-collected',
        warehouseApiController.authenticate,
        requireAuth,
        warehouseApiController.markItemsNotCollected,
    );
    app.post(
        '/api/monday/warehouse/orders/:id/warehouse-pallets/weights',
        warehouseApiController.authenticate,
        requireAuth,
        warehouseApiController.saveWarehousePalletWeights,
    );
    app.post(
        '/api/monday/warehouse/orders/:id/packages',
        warehouseApiController.authenticate,
        requireAuth,
        warehouseApiController.createPackage,
    );
    app.post(
        '/api/monday/warehouse/orders/:id/packages/:packageId/finish',
        warehouseApiController.authenticate,
        requireAuth,
        warehouseApiController.finishPackage,
    );
    app.post(
        '/api/monday/warehouse/orders/:id/finish',
        warehouseApiController.authenticate,
        requireAuth,
        warehouseApiController.finishCollecting,
    );
    app.get(
        '/api/monday/warehouse/orders/:id/finish',
        warehouseApiController.authenticate,
        requireAuth,
        warehouseApiController.finishCollecting,
    );

    return Promise.all([
        warehouseApiAuthService.initialize(),
        setupDriverApiRoutes(app, {
            baseDir,
            db,
            ordersBroadcast,
            requireAuth,
            warehouseBroadcast,
        }),
    ]);
}

module.exports = setupMagazynRoutes;
