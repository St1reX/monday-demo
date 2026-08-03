const fs = require('fs');
const path = require('path');
const multer = require('multer');

function ensureDir(dir) {
    if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
    }
}

function createImageUpload(uploadDir) {
    ensureDir(uploadDir);

    const storage = multer.diskStorage({
        destination: uploadDir,
        filename: (req, file, cb) => {
            const timestamp = Date.now();
            const randomStr = Math.random().toString(36).substring(2, 11);
            const filename = `screenshot_${timestamp}_${randomStr}.png`;
            cb(null, filename);
        },
    });

    return multer({
        storage,
        limits: { fileSize: 25 * 1024 * 1024 },
        fileFilter: (req, file, cb) => {
            if (file.mimetype.startsWith('image/')) {
                cb(null, true);
            } else {
                cb(new Error('Tylko pliki graficzne są dozwolone'));
            }
        },
    });
}

function createScreenshotUploads(rootDir) {
    const screenshotsProgiDir = path.join(
        rootDir,
        'data',
        'uploads',
        'products',
        'progi',
        'screenshots',
    );
    return {
        uploadScreenshotsProgi: createImageUpload(screenshotsProgiDir),
    };
}

module.exports = createScreenshotUploads;
