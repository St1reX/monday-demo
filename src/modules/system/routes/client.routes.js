const createClientController = require('../controllers/client.controller');
const createClientService = require('../services/client.service');

function setupClientRoutes(app, { ipNickMap }) {
    const clientService = createClientService({ ipNickMap });
    const controller = createClientController({ clientService });

    app.get('/client-ip', controller.getClientIp);
    app.get('/api/my-identity', controller.getIdentity);
}

module.exports = setupClientRoutes;
