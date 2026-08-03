const fs = require('fs');
const path = require('path');

function cloneJson(value) {
    return JSON.parse(JSON.stringify(value));
}

function createQueuedJsonFile({
    filePath,
    defaultValue,
    normalize = (value) => value,
    onError = console.error,
}) {
    let value = cloneJson(defaultValue);
    let loaded = false;
    let version = 0;
    let writeQueue = Promise.resolve();

    async function readFromDisk({ force = false } = {}) {
        const readVersion = version;
        let nextValue = cloneJson(defaultValue);
        try {
            const data = await fs.promises.readFile(filePath, 'utf8');
            nextValue = normalize(JSON.parse(data));
        } catch (error) {
            if (error.code !== 'ENOENT') {
                onError(`Error loading JSON file ${filePath}:`, error);
            }
        } finally {
            if (force || readVersion === version) {
                value = nextValue;
            }
            loaded = true;
        }
        return value;
    }

    const ready = readFromDisk();

    async function writeAtomic(nextValue) {
        await fs.promises.mkdir(path.dirname(filePath), { recursive: true });
        const tempPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
        try {
            await fs.promises.writeFile(
                tempPath,
                JSON.stringify(nextValue, null, 2),
                'utf8',
            );
            await fs.promises.rename(tempPath, filePath);
        } catch (error) {
            await fs.promises.unlink(tempPath).catch(() => undefined);
            throw error;
        }
    }

    function queueWrite(nextValue = value) {
        const snapshot = cloneJson(normalize(nextValue));
        value = snapshot;
        version += 1;
        writeQueue = writeQueue
            .catch(() => undefined)
            .then(() => writeAtomic(snapshot))
            .catch((error) => {
                onError(`Error saving JSON file ${filePath}:`, error);
            });
        return writeQueue;
    }

    function get() {
        return value;
    }

    function set(nextValue) {
        return queueWrite(nextValue);
    }

    function update(updater) {
        return queueWrite(updater(value));
    }

    return {
        get,
        isLoaded: () => loaded,
        ready,
        reload: () => readFromDisk({ force: true }),
        set,
        update,
    };
}

module.exports = createQueuedJsonFile;
