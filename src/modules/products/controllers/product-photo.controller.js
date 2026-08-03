const { sendJson } = require('./response');

function createProductPhotoController({ productPhotoService }) {
    const upload = (basePath) => (req, res) =>
        productPhotoService.getUploadedPhoto(req.file, basePath, (error, result) => sendJson(res, error, result));

    return {
        uploadProgiPhoto: upload('dzialy/progi/bolmazdj'),
    };
}

module.exports = createProductPhotoController;
