const { sendResult } = require('./response');

function createAdminMonitoringController({ adminMonitoringService }) {
    return {
        getConnectedIps: (req, res) => adminMonitoringService.getConnectedIps((error, result) => sendResult(res, error, result)),
        getIpNicknameList: (req, res) => adminMonitoringService.getIpNicknameList((error, result) => sendResult(res, error, result)),
        getMyIp: (req, res) => {
            const ip = (req.headers['x-forwarded-for'] || req.connection.remoteAddress || '').replace('::ffff:', '');
            adminMonitoringService.getMyIp(ip, (error, result) => sendResult(res, error, result));
        },
        validateLogin: (req, res) => adminMonitoringService.validateLogin(req.body.password, (error, result) => sendResult(res, error, result)),
        updateNickname: (req, res) => adminMonitoringService.updateNickname(req.body, (error, result) => sendResult(res, error, result)),
        deleteNickname: (req, res) => adminMonitoringService.deleteNickname(req.params.ip, (error, result) => sendResult(res, error, result)),
        getOrderLogs: (req, res) => adminMonitoringService.getOrderLogs((error, result) => sendResult(res, error, result)),
    };
}

module.exports = createAdminMonitoringController;
