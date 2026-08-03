const createDepartmentAdminController = require('../controllers/department-admin.controller');
const createDepartmentAdminService = require('../services/department-admin.service');

function setupDepartmentAdminRoutes(app, { db, requireAuth }) {
    const departmentAdminService = createDepartmentAdminService({ db });
    const controller = createDepartmentAdminController({ departmentAdminService });

    app.post('/admin/update-sku-dimension', requireAuth, controller.updateSKUDimension);
}

module.exports = setupDepartmentAdminRoutes;
