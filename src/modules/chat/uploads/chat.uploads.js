const fs = require('fs');
const path = require('path');
const multer = require('multer');

function createChatImageUpload(chatUploadsDir) {
    const chatImageStorage = multer.diskStorage({
        destination: (req, file, cb) => {
            const now = new Date();
            const yearMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
            const monthDir = path.join(chatUploadsDir, yearMonth);
            if (!fs.existsSync(monthDir)) {
                fs.mkdirSync(monthDir, { recursive: true });
            }
            cb(null, monthDir);
        },
        filename: (req, file, cb) => {
            const timestamp = Date.now();
            const randomStr = Math.random().toString(36).substring(2, 11);
            const filename = `${timestamp}_${randomStr}.png`;
            cb(null, filename);
        },
    });

    return multer({
        storage: chatImageStorage,
        limits: { fileSize: 5 * 1024 * 1024 },
        fileFilter: (req, file, cb) => {
            const allowedTypes = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
            if (allowedTypes.includes(file.mimetype)) {
                cb(null, true);
            } else {
                cb(new Error('Dozwolone są tylko pliki obrazów (JPG, PNG, GIF, WEBP)'));
            }
        },
    });
}

module.exports = createChatImageUpload;
