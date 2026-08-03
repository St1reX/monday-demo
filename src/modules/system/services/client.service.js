function createClientService({ ipNickMap }) {
    function getIdentity(clientIp) {
        const userData = ipNickMap[clientIp];
        let department = null;
        let nickname = null;

        if (userData) {
            if (typeof userData === 'string') {
                nickname = userData;
            } else if (typeof userData === 'object') {
                nickname = userData.nickname;
                department = userData.department;
            }
        }

        return { ip: clientIp, department, nickname };
    }

    return { getIdentity };
}

module.exports = createClientService;
