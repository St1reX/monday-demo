const fs = require('fs');
const multer = require('multer');
const path = require('path');

function createAvatarUpload() {
    return multer({
        storage: multer.diskStorage({
            destination: (req, file, callback) => {
                const directory = path.join(__dirname, '..', '..', '..', '..', 'data', 'uploads', 'avatars');
                if (!fs.existsSync(directory)) fs.mkdirSync(directory, { recursive: true });
                callback(null, directory);
            },
            filename: (req, file, callback) => {
                callback(null, `avatar_${req.session.user.id}_${Date.now()}.png`);
            },
        }),
        limits: { fileSize: 2 * 1024 * 1024 },
        fileFilter: (req, file, callback) => {
            const allowedTypes = /jpeg|jpg|png|webp/;
            if (allowedTypes.test(path.extname(file.originalname).toLowerCase()) && allowedTypes.test(file.mimetype)) {
                return callback(null, true);
            }
            callback(new Error('Tylko obrazy (jpg, png, webp) są dozwolone'));
        },
    });
}

module.exports = createAvatarUpload;
