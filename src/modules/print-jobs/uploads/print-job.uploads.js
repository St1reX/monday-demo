const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');

const ALLOWED_EXTENSIONS = new Set(['.pdf', '.docx']);
const ALLOWED_MIME_TYPES = new Set([
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
]);

function sanitizeBaseName(filename) {
    return path
        .basename(filename, path.extname(filename))
        .normalize('NFKD')
        .replace(/[^\w.-]+/g, '-')
        .replace(/-+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 80);
}

function createPrintJobUpload(printJobUploadsDir) {
    const storage = multer.diskStorage({
        destination: (req, file, cb) => {
            const now = new Date();
            const yearMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
            const monthDir = path.join(printJobUploadsDir, yearMonth);
            if (!fs.existsSync(monthDir)) {
                fs.mkdirSync(monthDir, { recursive: true });
            }
            cb(null, monthDir);
        },
        filename: (req, file, cb) => {
            const extension = path.extname(file.originalname || '').toLowerCase();
            const baseName = sanitizeBaseName(file.originalname || 'print-job') || 'print-job';
            const uniquePart = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}`;
            cb(null, `${baseName}-${uniquePart}${extension}`);
        },
    });

    return multer({
        storage,
        limits: { fileSize: 25 * 1024 * 1024 },
        fileFilter: (req, file, cb) => {
            const extension = path.extname(file.originalname || '').toLowerCase();
            if (ALLOWED_EXTENSIONS.has(extension) && ALLOWED_MIME_TYPES.has(file.mimetype)) {
                cb(null, true);
                return;
            }
            cb(new Error('Dozwolone sa tylko pliki PDF i DOCX'));
        },
    });
}

module.exports = createPrintJobUpload;
