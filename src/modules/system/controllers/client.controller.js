function normalizeClientIp(req) {
    const clientIp = req.ip || req.socket.remoteAddress || '';
    return clientIp.replace('::ffff:', '').replace('::1', '127.0.0.1');
}

function createClientController({ clientService }) {
    function getClientIp(req, res) {
        res.type('text/plain').send(normalizeClientIp(req));
    }

    function getIdentity(req, res) {
        res.json(clientService.getIdentity(normalizeClientIp(req)));
    }

    return { getClientIp, getIdentity };
}

module.exports = createClientController;
