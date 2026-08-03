const express = require('express');
const createDepartmentOrdersController = require('../controllers/department-orders.controller');
const createDepartmentOrdersService = require('../services/department-orders.service');

function setupDepartmentOrdersRoutes(app, {
    db,
    getData,
    saveData,
    getNicknameByIp,
    ordersBroadcast,
    warehouseMailNotifications,
}) {
    const departmentOrdersService = createDepartmentOrdersService({
        db,
        getData,
        saveData,
        getNicknameByIp,
        ordersBroadcast,
        warehouseMailNotifications,
    });
    const controller = createDepartmentOrdersController({ departmentOrdersService });

    app.get('/orders_list', controller.getOrdersList);
    app.post('/orders_list', controller.saveOrdersList);
    app.patch('/orders_list/:id/department', express.json(), controller.moveOrderDepartment);
    app.post('/orders_list/:id/ready-for-warehouse', express.json(), controller.markReadyForWarehouse);
    app.delete('/orders_list/:id/system', express.json(), controller.deleteOrderFromSystem);
}

module.exports = setupDepartmentOrdersRoutes;
