const createProductPhotoController = require('../controllers/product-photo.controller');
const createProductPhotoService = require('../services/product-photo.service');

function setupProductPhotoRoutes(
    app,
    { uploadProductPhotoProgi, requireAuth },
) {
    const productPhotoService = createProductPhotoService();
    const controller = createProductPhotoController({ productPhotoService });

    app.post(
        '/api/upload-product-photo/progi',
        requireAuth,
        uploadProductPhotoProgi.single('photo'),
        controller.uploadProgiPhoto,
    );
}

module.exports = setupProductPhotoRoutes;
