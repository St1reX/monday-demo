const fs = require('fs');
const path = require('path');
const multer = require('multer');

function createNewProductUpload(rootDir) {
    const stagingDirectory = path.join(rootDir, 'data', 'product-upload-staging');
    fs.mkdirSync(stagingDirectory, { recursive: true });

    return multer({
        storage: multer.diskStorage({
            destination: stagingDirectory,
            filename: (req, file, callback) => {
                const extension = path.extname(file.originalname);
                const uniqueName = `${Date.now()}-${Math.random().toString(36).slice(2)}${extension}`;
                callback(null, uniqueName);
            },
        }),
        limits: { fileSize: 50 * 1024 * 1024 },
    }).fields([
        { name: 'dxf', maxCount: 10 },
        { name: 'productPhoto', maxCount: 1 },
        { name: 'manufacturingImages', maxCount: 10 },
        { name: 'images', maxCount: 10 },
    ]);
}

module.exports = createNewProductUpload;
