const express = require('express');
const createDxfController = require('../controllers/dxf.controller');
const createDxfService = require('../services/dxf.service');

function setupDxfRoutes(
    app,
    {
        dxfProgiDir,
        uploadDxfProgi,
        requireAuth,
    },
) {
    const dxfService = createDxfService({ dxfProgiDir });
    const controller = createDxfController({ dxfService });

    app.get('/list-dxf-progi/:skuNumber', controller.listProgiDxf);
    app.get('/list-all-dxf-progi', controller.listAllProgiDxf);
    app.get('/download-dxf-progi/:filename', controller.downloadProgiDxf);
    app.post('/delete-dxf-progi', requireAuth, express.json(), controller.deleteProgiDxf);
    app.post('/upload-dxf-progi', requireAuth, uploadDxfProgi.single('dxf'), controller.uploadProgiDxf);
}

module.exports = setupDxfRoutes;
