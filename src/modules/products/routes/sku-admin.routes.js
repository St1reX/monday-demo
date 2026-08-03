const createSKUAdminController = require('../controllers/sku-admin.controller');
const createSKUAdminService = require('../services/sku-admin.service');

function setupSKUAdminRoutes(app, dependencies) {
    const skuAdminService = createSKUAdminService(dependencies);
    const controller = createSKUAdminController({ skuAdminService });
    const { requireAuth } = dependencies;

    app.post('/admin/update-sku-assignment', requireAuth, controller.updateProgiSKUAssignment);
    app.post('/admin/assign-product', requireAuth, controller.assignProduct);
    app.get('/tasks', requireAuth, controller.getTasks);
    app.post('/tasks', requireAuth, controller.saveTasks);
    app.get('/admin/sku-assignments', requireAuth, controller.getSKUAssignments);
    app.get('/admin/order-creators', requireAuth, controller.getOrderCreators);
}

module.exports = setupSKUAdminRoutes;
