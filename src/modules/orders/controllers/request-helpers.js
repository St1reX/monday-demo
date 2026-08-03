function getClientIp(req) {
    const clientIp = req.ip || req.connection.remoteAddress || req.socket.remoteAddress || 'unknown';
    return clientIp.replace('::ffff:', '');
}

function sanitizeTabName(tab) {
    const decodedTab = decodeURIComponent(tab);
    return decodedTab.replace(/['"\\\/:*?"<>|]/g, '_').trim();
}

module.exports = { getClientIp, sanitizeTabName };
