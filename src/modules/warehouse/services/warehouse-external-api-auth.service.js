const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

function createWarehouseExternalApiAuthService({ baseDir }) {
    let magazynApiKey = '';
    let magazynApiLogs = [];
    let magazynApiKeysWriteInProgress = false;
    let magazynApiKeysDirty = false;
    let magazynApiLogWriteInProgress = false;
    let magazynApiLogsDirty = false;
    let magazynApiKeysLastWriteError = null;
    let magazynApiLogsLastWriteError = null;

    function apiKeysPath() {
        return path.join(baseDir, 'data', 'magazyn-api-keys.json');
    }

    function apiLogsPath() {
        return path.join(baseDir, 'data', 'magazyn-api-logs.json');
    }

    function generateApiKey() {
        return `mak_${crypto.randomBytes(18).toString('hex')}`;
    }

    function normalizeStoredApiKey(value) {
        if (typeof value === 'string' && value.startsWith('mak_')) return value;
        if (value && typeof value === 'object' && typeof value.magazynApiKey === 'string') {
            return value.magazynApiKey.startsWith('mak_') ? value.magazynApiKey : '';
        }
        return '';
    }

    function saveApiKeys() {
        if (magazynApiKeysWriteInProgress) {
            magazynApiKeysDirty = true;
            return;
        }

        magazynApiKeysWriteInProgress = true;
        magazynApiKeysDirty = false;

        fs.writeFile(apiKeysPath(), JSON.stringify({ magazynApiKey }, null, 2), (error) => {
            magazynApiKeysWriteInProgress = false;
            if (error) {
                magazynApiKeysLastWriteError = error.message;
                console.error('Error saving Magazyn API keys:', error);
            } else {
                magazynApiKeysLastWriteError = null;
            }
            if (magazynApiKeysDirty) saveApiKeys();
        });
    }

    async function loadApiKeys() {
        let shouldPersistNormalizedKey = false;

        try {
            const storedKeys = JSON.parse(await fs.promises.readFile(apiKeysPath(), 'utf8'));
            magazynApiKey = normalizeStoredApiKey(storedKeys);
            shouldPersistNormalizedKey = Boolean(
                magazynApiKey &&
                    !(
                        storedKeys &&
                        typeof storedKeys === 'object' &&
                        storedKeys.magazynApiKey === magazynApiKey
                    ),
            );
        } catch (error) {
            if (error.code !== 'ENOENT') console.error('Error loading Magazyn API keys:', error);
            magazynApiKey = generateApiKey();
            shouldPersistNormalizedKey = true;
        }

        if (!magazynApiKey) {
            magazynApiKey = generateApiKey();
            shouldPersistNormalizedKey = true;
        }

        if (shouldPersistNormalizedKey) saveApiKeys();
    }

    async function loadApiLogs() {
        try {
            magazynApiLogs = JSON.parse(await fs.promises.readFile(apiLogsPath(), 'utf8'));
        } catch (error) {
            if (error.code !== 'ENOENT') console.error('Error loading Magazyn API logs:', error);
            magazynApiLogs = [];
        }
    }

    function flushApiLogs() {
        if (magazynApiLogWriteInProgress) {
            magazynApiLogsDirty = true;
            return;
        }

        magazynApiLogWriteInProgress = true;
        magazynApiLogsDirty = false;

        fs.writeFile(apiLogsPath(), JSON.stringify(magazynApiLogs, null, 2), (error) => {
            magazynApiLogWriteInProgress = false;
            if (error) {
                magazynApiLogsLastWriteError = error.message;
                console.error('Error saving Magazyn API logs:', error);
            } else {
                magazynApiLogsLastWriteError = null;
            }
            if (magazynApiLogsDirty) flushApiLogs();
        });
    }

    function logRequest(context, status) {
        magazynApiLogs.unshift({
            timestamp: new Date().toISOString(),
            method: context.method,
            endpoint: context.endpoint,
            status,
            ip: context.ip,
        });
        if (magazynApiLogs.length > 1000) magazynApiLogs = magazynApiLogs.slice(0, 1000);
        flushApiLogs();
    }

    function authenticateApiKeyValue(providedApiKey, context) {
        if (!providedApiKey) {
            logRequest(context, 'error');
            return 'Missing Magazyn API key';
        }
        if (providedApiKey !== magazynApiKey) {
            logRequest(context, 'error');
            return 'Invalid Magazyn API key';
        }
        return null;
    }

    function getApiKeys() {
        return {
            magazynApiKey,
            _persistence: {
                ok: !magazynApiKeysLastWriteError,
                lastError: magazynApiKeysLastWriteError,
            },
        };
    }

    function regenerateApiKey() {
        magazynApiKey = generateApiKey();
        saveApiKeys();
        return { success: true, magazynApiKey };
    }

    function getApiLogs() {
        const logs = magazynApiLogs.slice(0, 50);
        if (!magazynApiLogsLastWriteError) return logs;

        return [
            {
                timestamp: new Date().toISOString(),
                method: 'SYSTEM',
                endpoint: 'magazyn-api-logs persistence',
                status: 'error',
                error: magazynApiLogsLastWriteError,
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

module.exports = createWarehouseExternalApiAuthService;
