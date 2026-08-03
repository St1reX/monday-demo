const express = require('express');

const createAdminMonitoringController = require('../controllers/admin-monitoring.controller');
const createAdminMonitoringService = require('../services/admin-monitoring.service');

function setupAdminMonitoringRoutes(app, {
    io,
    setNicknameForIp,
    deleteNicknameByIp,
    orderLogs,
    rootDir,
}) {
    const adminMonitoringService = createAdminMonitoringService({
        io,
        setNicknameForIp,
        deleteNicknameByIp,
        orderLogs,
        rootDir,
    });
    const controller = createAdminMonitoringController({ adminMonitoringService });

    app.get('/admin/connected-ips', controller.getConnectedIps);
    app.get('/admin/ip-nick-list', controller.getIpNicknameList);
    app.get('/admin/my-ip', controller.getMyIp);
    app.post('/admin/validate-login', express.json(), controller.validateLogin);
    app.post('/admin/update-nickname', express.json(), controller.updateNickname);
    app.delete('/admin/nickname/:ip', controller.deleteNickname);
    app.get('/admin/order-logs', controller.getOrderLogs);
}

module.exports = setupAdminMonitoringRoutes;
