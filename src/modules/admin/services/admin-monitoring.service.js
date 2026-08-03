const path = require('path');
const createQueuedJsonFile = require('../../../shared/storage/queued-json-file');

function serviceError(status, message, body, cause) {
    const error = new Error(message);
    error.status = status;
    error.body = body;
    error.cause = cause;
    return error;
}

function createAdminMonitoringService({
    io,
    setNicknameForIp,
    deleteNicknameByIp,
    orderLogs,
    rootDir,
}) {
    const adminPassword = process.env.ADMIN_PASSWORD;
    const nicknamesFile = path.join(rootDir, 'data', 'nicknames.json');
    const nicknamesStore = createQueuedJsonFile({
        filePath: nicknamesFile,
        defaultValue: [],
        normalize: (data) =>
            Array.isArray(data)
                ? data
                : Object.entries(data || {}).map(([ip, info]) => ({
                      ip,
                      nick: info.nickname || '',
                      department: info.department || '',
                      realName: info.realName || '',
                      avatar: info.avatar || '',
                  })),
        onError: console.error,
    });
    function getSocketIoClients() {
        const clients = [];
        if (io?.sockets?.sockets) {
            for (const [, socket] of io.sockets.sockets) {
                const ip = (socket._clientIp || socket.handshake.address || '')
                    .replace('::ffff:', '')
                    .replace('::1', '127.0.0.1');
                if (ip) clients.push({ ip, identity: socket._identity || 'brak' });
            }
        }
        return clients;
    }
    function getConnectedIps(callback) {
        try {
            const clients = getSocketIoClients();
            const allIps = [...new Set(clients.map((client) => client.ip))];
            callback(null, {
                socketIO: {
                    count: clients.length,
                    ips: clients.map((client) => client.ip),
                    identities: clients.map((client) => client.identity),
                },
                allIps,
                total: allIps.length,
            });
        } catch (error) {
            console.error('Error in connected-ips:', error);
            callback(serviceError(500, error.message, null, error));
        }
    }
    function getIpNicknameList(callback) {
        nicknamesStore
            .reload()
            .then((loadedUsers) => {
                let users = loadedUsers;
                const activeIps = new Set(getSocketIoClients().map((client) => client.ip));
                users = users.map((user) => ({ ...user, active: activeIps.delete(user.ip) }));
                activeIps.forEach((ip) =>
                    users.push({
                        ip,
                        nick: '',
                        department: '',
                        realName: 'Gość',
                        status: 'pending',
                        active: true,
                    }),
                );
                callback(null, users);
            })
            .catch((error) => {
                console.error('Error in ip-nick-list:', error);
                callback(serviceError(500, error.message, [], error));
            });
    }
    const getMyIp = (ip, callback) => callback(null, { ip });
    function validateLogin(password, callback) {
        if (!adminPassword)
            return callback(
                serviceError(503, 'Admin password is not configured', {
                    success: false,
                    error: 'Admin password is not configured',
                }),
            );
        if (!password)
            return callback(
                serviceError(400, 'Hasło jest wymagane', {
                    success: false,
                    error: 'Hasło jest wymagane',
                }),
            );
        if (password !== adminPassword)
            return callback(
                serviceError(401, 'Nieprawidłowe hasło', {
                    success: false,
                    error: 'Nieprawidłowe hasło',
                }),
            );
        callback(null, { success: true });
    }
    function updateNickname({ ip, nickname, department, realName }, callback) {
        if (!ip) return callback(serviceError(400, 'IP address is required'));
        if (nickname === undefined || !nickname.trim())
            return callback(serviceError(400, 'Nickname is required'));
        setNicknameForIp(ip, nickname, department, realName);
        callback(null, { success: true });
    }
    const deleteNickname = (ip, callback) =>
        callback(null, { success: true, deleted: deleteNicknameByIp(ip) });
    const getOrderLogs = (callback) => callback(null, orderLogs.slice(-100));
    return {
        deleteNickname,
        getConnectedIps,
        getIpNicknameList,
        getMyIp,
        getOrderLogs,
        updateNickname,
        validateLogin,
    };
}

module.exports = createAdminMonitoringService;
