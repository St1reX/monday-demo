const multer = require('multer');

const createProductPhotoStorage = (uploadDir) =>
    multer.diskStorage({
        destination: uploadDir,
        filename: (req, file, cb) => {
            const skuCode = req.body.skuCode || 'unknown';
            const filename = `${skuCode}.png`;

            cb(null, filename);
        },
    });

function createProductPhotoUpload(uploadDir) {
    return multer({
        storage: createProductPhotoStorage(uploadDir),
        limits: { fileSize: 10 * 1024 * 1024 },
        fileFilter: (req, file, cb) => {
            if (file.mimetype.startsWith('image/')) cb(null, true);
            else cb(new Error('Tylko pliki graficzne są dozwolone'));
        },
    });
}

function createProductPhotoUploads({ bolmazdjProgiDir }) {
    return {
        uploadProductPhotoProgi: createProductPhotoUpload(bolmazdjProgiDir),
    };
}

module.exports = createProductPhotoUploads;
