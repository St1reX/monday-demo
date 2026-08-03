const multer = require('multer');

function createTaskCommentImageUpload(taskCommentUploadsDir) {
    const taskCommentImageStorage = multer.diskStorage({
        destination: (req, file, cb) => {
            cb(null, taskCommentUploadsDir);
        },
        filename: (req, file, cb) => {
            const timestamp = Date.now();
            const randomStr = Math.random().toString(36).substring(2, 11);
            const filename = `comment_${timestamp}_${randomStr}.png`;
            cb(null, filename);
        },
    });

    return multer({
        storage: taskCommentImageStorage,
        limits: { fileSize: 10 * 1024 * 1024 },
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

module.exports = createTaskCommentImageUpload;
