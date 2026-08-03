const createSKUThumbnailController = require('../controllers/sku-thumbnail.controller');
const createSKUThumbnailService = require('../services/sku-thumbnail.service');

function setupSKUThumbnailRoutes(app, { bolmazdjProgiDir, uploadSKUThumbnailProgi, requireAuth }) {
    const skuThumbnailService = createSKUThumbnailService({ bolmazdjProgiDir });
    const controller = createSKUThumbnailController({ skuThumbnailService });

    app.post(
        '/upload-sku-thumbnail-progi',
        requireAuth,
        uploadSKUThumbnailProgi.single('thumbnail'),
        controller.uploadProgiThumbnail,
    );
}

module.exports = setupSKUThumbnailRoutes;
