const createOrderManagementController = require('../controllers/order-management.controller');

function setupOrderManagementRoutes(app, { orderManagementService }) {
    const controller = createOrderManagementController({ orderManagementService });

    app.post('/api/braki/complete-order', controller.completeOrder);
}

module.exports = setupOrderManagementRoutes;
