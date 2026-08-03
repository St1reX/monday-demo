const createDepartmentConfigController = require('../controllers/department-config.controller');
const createDepartmentConfigService = require('../services/department-config.service');

function setupDepartmentConfigRoutes(app, { db, requireAuth }) {
    const departmentConfigService = createDepartmentConfigService({
        db,
    });
    const controller = createDepartmentConfigController({ departmentConfigService });

    app.get('/api/departments', controller.listDepartments);
    app.get('/api/departments/:departmentSlug/statuses', controller.getDepartmentStatuses);
    app.get('/api/departments/:departmentSlug/grafik', requireAuth, controller.getProductionSchedule);
    app.post('/api/departments/:departmentSlug/grafik', requireAuth, controller.saveProductionSchedule);

}

module.exports = setupDepartmentConfigRoutes;
