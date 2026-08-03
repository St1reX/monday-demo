const createCuttingPalletsController = require('../controllers/cutting-pallets.controller');
const createCuttingPalletsService = require('../services/cutting-pallets.service');

function setupCuttingPalletsRoutes(app, { db, ordersBroadcast }) {
    const cuttingPalletsService = createCuttingPalletsService({ db, ordersBroadcast });
    const controller = createCuttingPalletsController({ cuttingPalletsService });

    app.get('/cutting_pallets', controller.getCuttingPallets);
    app.post('/cutting_pallets', controller.saveCuttingPallets);
}

module.exports = setupCuttingPalletsRoutes;
