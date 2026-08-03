const createSystemController = require('../controllers/system.controller');
const createSystemService = require('../services/system.service');

function setupSystemRoutes(app, { io }) {
    const systemService = createSystemService({ io });
    const controller = createSystemController({ systemService });

    app.get('/health', controller.getHealth);
}

module.exports = setupSystemRoutes;
