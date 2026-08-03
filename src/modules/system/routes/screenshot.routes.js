const createScreenshotController = require('../controllers/screenshot.controller');
const createScreenshotService = require('../services/screenshot.service');

function setupScreenshotRoutes(app, { uploadScreenshotsProgi, requireAuth }) {
    const screenshotService = createScreenshotService();
    const controller = createScreenshotController({ screenshotService });

    app.post(
        '/upload-screenshot',
        requireAuth,
        uploadScreenshotsProgi.single('image'),
        controller.uploadProgiScreenshot,
    );
}

module.exports = setupScreenshotRoutes;
