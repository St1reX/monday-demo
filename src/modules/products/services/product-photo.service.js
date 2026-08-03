function createProductPhotoService() {
    function getUploadedPhoto(file, basePath, callback) {
        if (!file) {
            const error = new Error('Nie przesłano zdjęcia');
            error.status = 400;
            return callback(error);
        }
        callback(null, { success: true, filename: file.filename, path: `${basePath}/${file.filename}` });
    }
    return { getUploadedPhoto };
}

module.exports = createProductPhotoService;
