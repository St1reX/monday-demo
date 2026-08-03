const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

function createDriverApiAuthService({ baseDir }) {
    let driverApiKey = '';
    let driverApiLogs = [];
    let driverApiKeysWriteInProgress = false;
    let driverApiKeysDirty = false;
    let driverApiLogWriteInProgress = false;
    let driverApiLogsDirty = false;
    let driverApiKeysLastWriteError = null;
    let driverApiLogsLastWriteError = null;

    function apiKeysPath() {
        return path.join(baseDir, 'data', 'driver-api-keys.json');
    }

    function apiLogsPath() {
        return path.join(baseDir, 'data', 'driver-api-logs.json');
    }

    function generateApiKey() {
        return `dak_${crypto.randomBytes(18).toString('hex')}`;
    }

    function normalizeStoredApiKey(value) {
        if (typeof value === 'string' && value.startsWith('dak_')) return value;
        if (value && typeof value === 'object' && typeof value.driverApiKey === 'string') {
            return value.driverApiKey.startsWith('dak_') ? value.driverApiKey : '';
        }
        return '';
    }

    function saveApiKeys() {
        if (driverApiKeysWriteInProgress) {
            driverApiKeysDirty = true;
            return;
        }

        driverApiKeysWriteInProgress = true;
        driverApiKeysDirty = false;

        fs.writeFile(apiKeysPath(), JSON.stringify({ driverApiKey }, null, 2), (error) => {
            driverApiKeysWriteInProgress = false;
            if (error) {
                driverApiKeysLastWriteError = error.message;
                console.error('Error saving Driver API keys:', error);
            } else {
                driverApiKeysLastWriteError = null;
            }
            if (driverApiKeysDirty) saveApiKeys();
        });
    }

    async function loadApiKeys() {
        let shouldPersistNormalizedKey = false;

        try {
            const storedKeys = JSON.parse(await fs.promises.readFile(apiKeysPath(), 'utf8'));
            driverApiKey = normalizeStoredApiKey(storedKeys);
            shouldPersistNormalizedKey = Boolean(
                driverApiKey &&
                    !(
                        storedKeys &&
                        typeof storedKeys === 'object' &&
                        storedKeys.driverApiKey === driverApiKey
                    ),
            );
        } catch (error) {
            if (error.code !== 'ENOENT') console.error('Error loading Driver API keys:', error);
            driverApiKey = generateApiKey();
            shouldPersistNormalizedKey = true;
        }

        if (!driverApiKey) {
            driverApiKey = generateApiKey();
            shouldPersistNormalizedKey = true;
        }

        if (shouldPersistNormalizedKey) saveApiKeys();
    }

    async function loadApiLogs() {
        try {
            driverApiLogs = JSON.parse(await fs.promises.readFile(apiLogsPath(), 'utf8'));
        } catch (error) {
            if (error.code !== 'ENOENT') console.error('Error loading Driver API logs:', error);
            driverApiLogs = [];
        }
    }

    function flushApiLogs() {
        if (driverApiLogWriteInProgress) {
            driverApiLogsDirty = true;
            return;
        }

        driverApiLogWriteInProgress = true;
        driverApiLogsDirty = false;

        fs.writeFile(apiLogsPath(), JSON.stringify(driverApiLogs, null, 2), (error) => {
            driverApiLogWriteInProgress = false;
            if (error) {
                driverApiLogsLastWriteError = error.message;
                console.error('Error saving Driver API logs:', error);
            } else {
                driverApiLogsLastWriteError = null;
            }
            if (driverApiLogsDirty) flushApiLogs();
        });
    }

    function logRequest(context, status) {
        driverApiLogs.unshift({
            timestamp: new Date().toISOString(),
            method: context.method,
            endpoint: context.endpoint,
            status,
            ip: context.ip,
        });
        if (driverApiLogs.length > 1000) driverApiLogs = driverApiLogs.slice(0, 1000);
        flushApiLogs();
    }

    function authenticateApiKeyValue(providedApiKey, context) {
        if (!providedApiKey) {
            logRequest(context, 'error');
            return 'Missing Driver API key';
        }
        if (providedApiKey !== driverApiKey) {
            logRequest(context, 'error');
            return 'Invalid Driver API key';
        }
        return null;
    }

    function getApiKeys() {
        return {
            driverApiKey,
            _persistence: {
                ok: !driverApiKeysLastWriteError,
                lastError: driverApiKeysLastWriteError,
            },
        };
    }

    function regenerateApiKey() {
        driverApiKey = generateApiKey();
        saveApiKeys();
        return { success: true, driverApiKey };
    }

    function getApiLogs() {
        const logs = driverApiLogs.slice(0, 50);
        if (!driverApiLogsLastWriteError) return logs;

        return [
            {
                timestamp: new Date().toISOString(),
                method: 'SYSTEM',
                endpoint: 'driver-api-logs persistence',
                status: 'error',
                error: driverApiLogsLastWriteError,
            },
            ...logs,
        ];
    }

    function initialize() {
        return Promise.all([loadApiKeys(), loadApiLogs()]);
    }

    return {
        authenticateApiKeyValue,
        getApiKeys,
        getApiLogs,
        initialize,
        logRequest,
        regenerateApiKey,
    };
}

module.exports = createDriverApiAuthService;
