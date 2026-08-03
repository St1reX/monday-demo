const createMergeController = require('../controllers/merge.controller');
const createMergeService = require('../services/merge.service');

function setupMergeRoutes(app, { db }) {
    const mergeService = createMergeService({ db });
    const controller = createMergeController({ mergeService });

    app.get('/api/merge/list-departments', controller.listDepartments);
    app.get('/api/merge/list-tabs', controller.listTabs);
    app.get('/api/merge/get-pallet-products', controller.getPalletProducts);
}

module.exports = setupMergeRoutes;
