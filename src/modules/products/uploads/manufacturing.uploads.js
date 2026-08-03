const multer = require('multer');

function createManufacturingUpload(uploadDir) {
    const storage = multer.diskStorage({
        destination: uploadDir,
        filename: (req, file, cb) => {
            const skuCode = req.body.skuCode || 'unknown';
            const timestamp = Date.now();
            const randomStr = Math.random().toString(36).substring(2, 11);
            const filename = `${skuCode}_${timestamp}_${randomStr}.png`;
            cb(null, filename);
        },
    });

    return multer({
        storage,
        limits: { fileSize: 10 * 1024 * 1024 },
        fileFilter: (req, file, cb) => {
            if (file.mimetype.startsWith('image/')) {
                cb(null, true);
            } else {
                cb(new Error('Tylko pliki graficzne są dozwolone'));
            }
        },
    });
}

function createManufacturingUploads({ productinfophotoProgiDir }) {
    return {
        uploadManufacturingProgi: createManufacturingUpload(productinfophotoProgiDir),
    };
}

module.exports = createManufacturingUploads;
