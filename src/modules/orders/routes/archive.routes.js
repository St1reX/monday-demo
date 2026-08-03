const createArchiveController = require('../controllers/archive.controller');
const createArchiveService = require('../services/archive.service');

function setupArchiveRoutes(app, dependencies) {
    const archiveService = createArchiveService(dependencies);
    const controller = createArchiveController({ archiveService });

    ['archive_orders'].forEach((table) => {
        const handlers = controller.createArchiveHandlers(table);
        app.get(`/${table}`, handlers.getArchive);
        app.post(`/${table}/append`, handlers.appendArchive);
    });

    [
        ['braki_archive_orders', { filterByRange: true }],
    ].forEach(([table, options]) => {
        const handlers = controller.createBrakiArchiveHandlers(table, options);
        app.get(`/${table}`, handlers.getArchive);
        app.post(`/${table}`, handlers.saveArchive);
    });

}

module.exports = setupArchiveRoutes;
