function createScreenshotController({ screenshotService }) {
    function uploadScreenshot(basePath) {
        return function sendUploadedScreenshot(req, res) {
            if (!req.file) {
                return res.status(400).json({ error: 'Nie przeslano zdjecia' });
            }

            res.json(screenshotService.getUploadedScreenshot(req.file, basePath));
        };
    }

    return {
        uploadProgiScreenshot: uploadScreenshot('dzialy/progi/screenshots'),
    };
}

module.exports = createScreenshotController;
