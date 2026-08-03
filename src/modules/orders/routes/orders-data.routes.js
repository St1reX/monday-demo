const createOrdersDataController = require('../controllers/orders-data.controller');
const createOrdersDataService = require('../services/orders-data.service');

function setupOrdersDataRoutes(app, { db, getNicknameByIp, ordersBroadcast }) {
    const ordersDataService = createOrdersDataService({ db, getNicknameByIp, ordersBroadcast });
    const controller = createOrdersDataController({ ordersDataService, getNicknameByIp });

    app.get('/orders', controller.getOrders);
    app.post('/orders', controller.saveOrders);
    app.post('/api/patch-order', controller.patchOrder);
    app.delete('/orders/:tab/items/:itemId', controller.deleteOrderItem);
}

module.exports = setupOrdersDataRoutes;
