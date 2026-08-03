const createContractorController = require('../controllers/contractor.controller');
const createContractorService = require('../services/contractor.service');

function setupContractorRoutes(app, { baseDir, createContractorPhotoUpload, db, requireAuth }) {
    const contractorService = createContractorService({ baseDir, db });
    const contractorPhotoUpload = createContractorPhotoUpload(contractorService.getContractorsDir);
    const controller = createContractorController({ contractorService, contractorPhotoUpload });

    app.get('/api/:dept/contractors', controller.validateDepartment, controller.getContractors);
    app.post(
        '/api/:dept/contractors',
        requireAuth,
        controller.validateDepartment,
        controller.uploadContractorPhoto,
        controller.addContractor,
    );
    app.delete(
        '/api/:dept/contractors/:name',
        requireAuth,
        controller.validateDepartment,
        controller.deleteContractor,
    );
}

module.exports = setupContractorRoutes;
