const fs = require('fs');
const path = require('path');

function serviceError(status, message, cause) {
    const error = new Error(message);
    error.status = status;
    error.cause = cause;
    return error;
}

function createManufacturingService({ productinfophotoProgiDir }) {
    const directories = {
        progi: productinfophotoProgiDir,
    };

    function getUploadedImage(file, relativeBasePath, errorContext, callback) {
        try {
            if (!file) return callback(serviceError(400, 'Nie przesłano pliku'));
            callback(null, {
                success: true,
                path: `${relativeBasePath}/${file.filename}`,
                filename: file.filename,
            });
        } catch (error) {
            console.error(`Manufacturing image upload error for ${errorContext}:`, error);
            callback(serviceError(500, 'Błąd podczas uploadu zdjęcia', error));
        }
    }

    function deleteImage(filename, directory, errorContext, callback) {
        try {
            if (!filename) return callback(serviceError(400, 'Nie podano nazwy pliku'));
            const filePath = path.join(directory, path.basename(filename));
            if (!fs.existsSync(filePath)) return callback(serviceError(404, 'Plik nie istnieje'));
            fs.unlinkSync(filePath);
            callback(null, { success: true });
        } catch (error) {
            console.error(`Error deleting manufacturing image for ${errorContext}:`, error);
            callback(serviceError(500, 'Błąd podczas usuwania pliku', error));
        }
    }

    return { deleteImage, directories, getUploadedImage };
}

module.exports = createManufacturingService;
