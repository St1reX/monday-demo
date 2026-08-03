const multer = require('multer');

function createContractorPhotoUpload(getContractorsDir) {
    const contractorPhotoStorage = multer.diskStorage({
        destination: (req, file, cb) => {
            cb(null, getContractorsDir(req.params.dept));
        },
        filename: (req, file, cb) => {
            const companyName = req.body.name ? req.body.name.trim() : `firma_${Date.now()}`;
            const safeName = companyName.replace(/[^a-z0-9A-Z_ \-.]/gi, '');
            cb(null, `${safeName}.png`);
        },
    });

    return multer({
        storage: contractorPhotoStorage,
        limits: { fileSize: 5 * 1024 * 1024 },
        fileFilter: (req, file, cb) => {
            if (file.mimetype.startsWith('image/')) cb(null, true);
            else cb(new Error('To nie jest plik graficzny!'), false);
        },
    });
}

module.exports = createContractorPhotoUpload;
