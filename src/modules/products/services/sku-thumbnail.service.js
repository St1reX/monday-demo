const fs = require('fs');
const path = require('path');

function serviceError(message, cause) {
    const error = new Error(message);
    error.cause = cause;
    return error;
}

function createSKUThumbnailService({ bolmazdjProgiDir }) {
    function uploadProgiThumbnail(file, skuCode, callback) {
        try {
            if (!file) {
                const error = serviceError('Nie przesłano pliku');
                error.status = 400;
                return callback(error);
            }
            const filename = `${skuCode || 'unknown'}.png`;
            fs.promises
                .writeFile(path.join(bolmazdjProgiDir, filename), file.buffer)
                .then(() =>
                    callback(null, {
                        success: true,
                        filename,
                        path: `/dzialy/progi/bolmazdj/${filename}`,
                    }),
                )
                .catch((error) => {
                    console.error('SKU thumbnail upload error for progi:', error);
                    callback(serviceError('Błąd podczas uploadu zdjęcia', error));
                });
        } catch (error) {
            console.error('SKU thumbnail upload error for progi:', error);
            callback(serviceError('Błąd podczas uploadu zdjęcia', error));
        }
    }

    return { uploadProgiThumbnail };
}

module.exports = createSKUThumbnailService;
