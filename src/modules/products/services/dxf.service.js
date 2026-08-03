const fs = require('fs');
const path = require('path');

function serviceError(status, message, cause) {
    const error = new Error(message);
    error.status = status;
    error.cause = cause;
    return error;
}

function sanitizeSKUCodeForFilename(value) {
    const sanitized = String(value || 'unknown')
        .trim()
        .replace(/[^a-zA-Z0-9._-]/g, '_')
        .replace(/_+/g, '_')
        .replace(/^\.+/, '')
        .slice(0, 120);
    return sanitized || 'unknown';
}

function createDxfService({ dxfProgiDir }) {
    function listSKUFiles(directory, skuNumber, matcher) {
        return fs.readdirSync(directory).filter((file) => matcher(file, skuNumber)).sort();
    }

    function downloadFile(directory, filename, notFoundMessage, callback) {
        const filePath = path.join(directory, filename);
        if (!fs.existsSync(filePath)) return callback(serviceError(404, notFoundMessage));
        callback(null, { filePath, filename });
    }

    function deleteFile(directory, filename, missingMessage, notFoundMessage, callback) {
        if (!filename) return callback(serviceError(400, missingMessage));
        const filePath = path.join(directory, path.basename(filename));
        try {
            if (!fs.existsSync(filePath)) return callback(serviceError(404, notFoundMessage));
            fs.unlinkSync(filePath);
            callback(null, { success: true });
        } catch (error) {
            console.error('Error deleting DXF file:', error);
            callback(serviceError(500, 'Błąd podczas usuwania pliku', error));
        }
    }

    function uploadDxf(directory, relativeBasePath, file, skuCode, callback) {
        if (!file) return callback(serviceError(400, 'Nie przesłano pliku DXF'));
        try {
            const code = sanitizeSKUCodeForFilename(skuCode);
            const existingFiles = fs.readdirSync(directory).filter(
                (entry) => entry.startsWith(code + '.') || entry.startsWith(code + '('),
            );
            const filename =
                existingFiles.length === 0
                    ? `${code}.dxf`
                    : `${code}(${existingFiles.length + 1}).dxf`;
            fs.writeFileSync(path.join(directory, filename), file.buffer);
            callback(null, { success: true, filename, path: `${relativeBasePath}/${filename}` });
        } catch (error) {
            console.error('Error saving DXF file:', error);
            callback(serviceError(500, 'Błąd podczas zapisywania pliku', error));
        }
    }

    function listProgiDxf(skuNumber, callback) {
        try {
            const safeSKUNumber = sanitizeSKUCodeForFilename(skuNumber);
            const files = listSKUFiles(
                dxfProgiDir,
                safeSKUNumber,
                (file, number) =>
                    file.replace(/\((\d+)\)\.dxf$/, '').replace(/\.dxf$/, '') === number,
            );
            callback(null, { files });
        } catch (error) {
            console.error('Error listing DXF files for progi:', error);
            callback(serviceError(500, 'Błąd podczas pobierania listy plików', error));
        }
    }

    function listAllProgiDxf(callback) {
        try {
            const counts = {};
            fs.readdirSync(dxfProgiDir).forEach((file) => {
                const skuNumber = file.replace(/\((\d+)\)\.dxf$/, '').replace(/\.dxf$/, '');
                counts[skuNumber] = (counts[skuNumber] || 0) + 1;
            });
            callback(null, counts);
        } catch (error) {
            console.error('Error listing all DXF files for progi:', error);
            callback(serviceError(500, 'Błąd podczas pobierania listy plików', error));
        }
    }

    return {
        deleteProgiDxf: (filename, callback) =>
            deleteFile(dxfProgiDir, filename, 'Nie podano nazwy pliku', 'Plik nie istnieje', callback),
        downloadProgiDxf: (filename, callback) =>
            downloadFile(dxfProgiDir, filename, 'Plik nie istnieje', callback),
        listAllProgiDxf,
        listProgiDxf,
        uploadProgiDxf: (file, skuCode, callback) =>
            uploadDxf(dxfProgiDir, 'dzialy/progi/plikidxf', file, skuCode, callback),
    };
}

module.exports = createDxfService;
