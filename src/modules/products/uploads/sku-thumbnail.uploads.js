const multer = require('multer');

function createSKUThumbnailUpload() {
    return multer({
        storage: multer.memoryStorage(),
        limits: { fileSize: 5 * 1024 * 1024 },
        fileFilter: (req, file, cb) => {
            if (file.mimetype.startsWith('image/')) {
                cb(null, true);
            } else {
                cb(new Error('Tylko pliki graficzne są dozwolone'));
            }
        },
    });
}

module.exports = createSKUThumbnailUpload;
