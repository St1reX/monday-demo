const { sendJson } = require('./response');

function createManufacturingController({ manufacturingService }) {
    const upload = (basePath, errorContext) => (req, res) =>
        manufacturingService.getUploadedImage(req.file, basePath, errorContext, (error, result) =>
            sendJson(res, error, result),
        );
    const remove = (directory, errorContext) => (req, res) =>
        manufacturingService.deleteImage(req.body.filename, directory, errorContext, (error, result) =>
            sendJson(res, error, result),
        );

    return {
        deleteProgiImage: remove(manufacturingService.directories.progi, 'progi'),
        uploadProgiImage: upload('/dzialy/progi/productinfophoto', 'progi'),
    };
}

module.exports = createManufacturingController;
