const { sendJson } = require('./response');

function createSKUThumbnailController({ skuThumbnailService }) {
    function uploadProgiThumbnail(req, res) {
        skuThumbnailService.uploadProgiThumbnail(req.file, req.body.skuCode, (error, result) =>
            sendJson(res, error, result),
        );
    }
    return { uploadProgiThumbnail };
}

module.exports = createSKUThumbnailController;
