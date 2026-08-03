const createStatsController = require('../controllers/stats.controller');
const createStatsService = require('../services/stats.service');

function setupStatsRoutes(app, dependencies) {
    const statsService = createStatsService(dependencies);
    const controller = createStatsController({ statsService });
    const { requireAuth } = dependencies;

    ['braki_stats'].forEach((table) => {
        const handlers = controller.createStatsHandlers(table);
        app.get(`/${table}`, requireAuth, handlers.getStats);
        app.post(`/${table}`, requireAuth, handlers.saveStats);
    });

    app.get('/company_stats', requireAuth, controller.getCompanyStats);
    app.post('/company_stats', requireAuth, controller.saveCompanyStats);
    app.get('/api/admin/statistics', requireAuth, controller.getAdminStatistics);
    app.delete('/api/admin/statistics', requireAuth, controller.clearProductStats);
}

module.exports = setupStatsRoutes;
