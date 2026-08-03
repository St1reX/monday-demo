const createManufacturingController = require('../controllers/manufacturing.controller');
const createManufacturingService = require('../services/manufacturing.service');

function setupManufacturingRoutes(
    app,
    {
        productinfophotoProgiDir,
        uploadManufacturingProgi,
        requireAuth,
    },
) {
    const manufacturingService = createManufacturingService({
        productinfophotoProgiDir,
    });
    const controller = createManufacturingController({ manufacturingService });

    app.post(
        '/upload-manufacturing-image-progi',
        requireAuth,
        uploadManufacturingProgi.single('image'),
        controller.uploadProgiImage,
    );
    app.post('/delete-manufacturing-image-progi', requireAuth, controller.deleteProgiImage);
}

module.exports = setupManufacturingRoutes;
