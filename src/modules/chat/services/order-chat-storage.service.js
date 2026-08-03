const fs = require('fs');
const path = require('path');

function createOrderChatStorage({
    rootDir = path.join(__dirname, '..', '..', '..', '..'),
} = {}) {
    const pendingWrites = new Map();
    const dataDir = path.join(rootDir, 'data', 'order-chat');
    const imagesDir = path.join(rootDir, 'data', 'uploads', 'order-chat', 'images');

    async function ensureDirs() {
        await Promise.all(
            [dataDir, imagesDir].map((directory) =>
                fs.promises.mkdir(directory, { recursive: true }),
            ),
        );
    }

    function queueWrite(file, data) {
        const previousWrite = pendingWrites.get(file) || Promise.resolve();
        const nextWrite = previousWrite
            .catch(() => undefined)
            .then(() => fs.promises.writeFile(file, data));

        pendingWrites.set(file, nextWrite);
        const clearCompletedWrite = () => {
            if (pendingWrites.get(file) === nextWrite) {
                pendingWrites.delete(file);
            }
        };
        nextWrite.then(clearCompletedWrite, clearCompletedWrite);

        return nextWrite;
    }

    async function saveImage(orderId, messageId, base64Data) {
        if (!base64Data || typeof base64Data !== 'string') {
            return null;
        }

        const base64Content = base64Data.replace(/^data:image\/\w+;base64,/, '');
        if (!base64Content) {
            return null;
        }

        const buffer = Buffer.from(base64Content, 'base64');
        if (buffer.length === 0) {
            return null;
        }

        await ensureDirs();

        const extension = getImageExtension(base64Data);
        const safeOrderId = String(orderId).replace(/[^a-zA-Z0-9_-]/g, '_');
        const filename = `${safeOrderId}_${messageId}.${extension}`;
        const filePath = path.resolve(imagesDir, filename);

        await queueWrite(filePath, buffer);
        return `czatzamowieniazdjecia/${filename}`;
    }

    function getImageExtension(base64Data) {
        if (base64Data.includes('image/jpeg') || base64Data.includes('image/jpg')) return 'jpg';
        if (base64Data.includes('image/webp')) return 'webp';
        if (base64Data.includes('image/gif')) return 'gif';
        return 'png';
    }

    async function deleteImage(imagePath) {
        const filename = path.basename(imagePath);
        const fullPath = path.join(imagesDir, filename);
        try {
            await fs.promises.rename(fullPath, `${fullPath}.deleted`);
            return true;
        } catch (error) {
            if (error.code === 'ENOENT') {
                return false;
            }
            throw error;
        }
    }

    return {
        deleteImage,
        ensureDirs,
        saveImage,
    };
}

module.exports = createOrderChatStorage;
