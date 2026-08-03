function createScreenshotService() {
    function getUploadedScreenshot(file, basePath) {
        return {
            success: true,
            filename: file.filename,
            path: `${basePath}/${file.filename}`,
        };
    }

    return { getUploadedScreenshot };
}

module.exports = createScreenshotService;
