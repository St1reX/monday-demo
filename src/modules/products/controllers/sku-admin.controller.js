const { sendJson } = require('./response');

function getClientIp(req) {
    return req.ip || req.connection.remoteAddress || req.socket.remoteAddress || 'unknown';
}

function createSKUAdminController({ skuAdminService }) {
    const noArgs = (method) => (req, res) => skuAdminService[method]((error, result) => sendJson(res, error, result));
    const body = (method) => (req, res) => skuAdminService[method](req.body, (error, result) => sendJson(res, error, result));

    function saveTasks(req, res) {
        skuAdminService.saveTasks(req.body, getClientIp(req), (error, result) => sendJson(res, error, result));
    }
    return {
        assignProduct: body('assignProduct'),
        getSKUAssignments: (req, res) =>
            skuAdminService.getSKUAssignments(req.query, (error, result) => sendJson(res, error, result)),
        getOrderCreators: noArgs('getOrderCreators'),
        getTasks: noArgs('getTasks'),
        saveTasks,
        updateProgiSKUAssignment: body('updateProgiSKUAssignment'),
    };
}

module.exports = createSKUAdminController;
