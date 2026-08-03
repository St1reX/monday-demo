const createInventoryController = require('../controllers/inventory.controller');
const createInventoryService = require('../services/inventory.service');

function setupInventoryRoutes(app, { db, ordersBroadcast, requireAuth, warehouseBroadcast }) {
    const inventoryService = createInventoryService({ db, ordersBroadcast, warehouseBroadcast });
    const controller = createInventoryController({ inventoryService });

    app.get('/pallets', requireAuth, controller.getPallets);
    app.post('/pallets', requireAuth, controller.savePallets);
    app.delete('/pallets', requireAuth, controller.deletePallets);
    app.get('/rolls', requireAuth, controller.getRolls);
    app.post('/rolls', requireAuth, controller.saveRolls);
}

module.exports = setupInventoryRoutes;
