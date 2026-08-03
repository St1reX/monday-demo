const fs = require('fs');
const path = require('path');

function createNicknameStore({ rootDir }) {
    const ipNickMap = {};
    const nicknamesFile = path.join(rootDir, 'data', 'nicknames.json');

    function saveNicknames() {
        try {
            fs.writeFileSync(nicknamesFile, JSON.stringify(ipNickMap, null, 2));
        } catch (error) {
            console.error('Error saving nicknames:', error);
        }
    }

    function loadNicknames() {
        try {
            if (fs.existsSync(nicknamesFile)) {
                const data = fs.readFileSync(nicknamesFile, 'utf8');
                const nicknames = JSON.parse(data);
                Object.assign(ipNickMap, nicknames);
            }
        } catch (error) {
            console.error('Error loading nicknames:', error);
            fs.writeFileSync(nicknamesFile, '{}');
        }
    }

    function setNicknameForIp(ip, nickname, department = '', realName = '') {
        if (nickname && nickname.trim()) {
            if (typeof ipNickMap[ip] === 'string') {
                ipNickMap[ip] = {
                    nickname: ipNickMap[ip],
                    department: '',
                    realName: '',
                };
            }

            if (!ipNickMap[ip] || typeof ipNickMap[ip] !== 'object') {
                ipNickMap[ip] = {
                    nickname: '',
                    department: '',
                    realName: '',
                };
            }

            ipNickMap[ip].nickname = nickname.trim();
            if (department !== undefined) ipNickMap[ip].department = department;
            if (realName !== undefined) ipNickMap[ip].realName = realName;

            saveNicknames();
            return true;
        }
        return false;
    }

    function getNicknameByIp(ip) {
        if (ipNickMap[ip]) {
            if (typeof ipNickMap[ip] === 'string') {
                return ipNickMap[ip];
            } else if (ipNickMap[ip] && ipNickMap[ip].nickname) {
                return ipNickMap[ip].nickname;
            }
        }
        return 'Nieznany';
    }

    function deleteNicknameByIp(ip) {
        if (!ipNickMap[ip]) return false;

        delete ipNickMap[ip];
        saveNicknames();
        return true;
    }

    return {
        deleteNicknameByIp,
        getNicknameByIp,
        ipNickMap,
        loadNicknames,
        saveNicknames,
        setNicknameForIp,
    };
}

module.exports = createNicknameStore;
