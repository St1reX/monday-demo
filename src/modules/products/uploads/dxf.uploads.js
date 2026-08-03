const multer = require('multer');

function createDxfUpload() {
    return multer({
        storage: multer.memoryStorage(),
        limits: { fileSize: 5 * 1024 * 1024 },
        fileFilter: (req, file, cb) => {
            if (file.originalname.toLowerCase().endsWith('.dxf')) {
                cb(null, true);
            } else {
                cb(new Error('Tylko pliki DXF są dozwolone'));
            }
        },
    });
}

function createDxfUploads() {
    return {
        uploadDxfProgi: createDxfUpload(),
    };
}

module.exports = createDxfUploads;
