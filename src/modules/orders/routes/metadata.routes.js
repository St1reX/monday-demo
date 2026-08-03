const createMetadataController = require('../controllers/metadata.controller');
const createMetadataService = require('../services/metadata.service');

function setupMetadataRoutes(app, { db, ordersBroadcast }) {
    const metadataService = createMetadataService({
        db,
        ordersBroadcast,
    });
    const controller = createMetadataController({ metadataService });

    app.get('/dates', controller.getDates);
    app.post('/dates', controller.saveDates);
    app.delete('/dates', controller.deleteDates);
}

module.exports = setupMetadataRoutes;
