const createAccountingController = require('../controllers/accounting.controller');
const createAccountingService = require('../services/accounting.service');

function setupAccountingRoutes(app, { db }) {
    const accountingService = createAccountingService({ db });
    const controller = createAccountingController({ accountingService });

    app.get('/admin/accounting-data', controller.getAccountingData);
    app.post('/admin/accounting-entry', controller.createAccountingEntry);
    app.delete('/admin/accounting-entry/:id', controller.deleteAccountingEntry);
}

module.exports = setupAccountingRoutes;
