const createPrintJobsController = require('../controllers/print-jobs.controller');
const createPrintJobsService = require('../services/print-jobs.service');

function createUploadMiddleware(uploadPrintJobFile) {
    if (!uploadPrintJobFile) return (req, res, next) => next();
    return (req, res, next) => {
        uploadPrintJobFile.single('file')(req, res, (error) => {
            if (!error) {
                next();
                return;
            }
            res.status(400).json({ error: error.message || 'Nie udalo sie wgrac pliku' });
        });
    };
}

function setupPrintJobsRoutes(app, { db, baseDir, printJobsService, printJobAlertsService, uploadPrintJobFile }) {
    const service = printJobsService || createPrintJobsService({ db, baseDir });
    const controller = createPrintJobsController({
        printJobsService: service,
        printJobAlertsService,
    });

    app.get('/admin/print-jobs/departments', controller.listDepartments);
    app.get('/admin/print-jobs/clients', controller.listClients);
    app.post('/admin/print-jobs/clients', controller.createClient);
    app.get('/admin/print-jobs/clients/:clientId', controller.getClient);
    app.delete('/admin/print-jobs/clients/:clientId', controller.deleteClient);
    app.get('/admin/print-jobs/clients/:clientId/jobs', controller.listClientJobs);
    app.get('/admin/print-jobs/statuses', controller.listStatuses);
    app.get('/admin/print-jobs/jobs', controller.listJobs);
    app.post('/admin/print-jobs/jobs', createUploadMiddleware(uploadPrintJobFile), controller.createJob);
    app.patch('/admin/print-jobs/jobs/:jobId/status', controller.updateJobStatus);
    app.post('/admin/print-jobs/test-alert-mail', controller.sendTestAlertMail);

    app.get('/api/print/jobs/claim', controller.claimJobs);
    app.post('/api/print/jobs/:jobId/complete', controller.completeJob);
    app.post('/api/print/jobs/:jobId/failed', controller.failJob);

    return service;
}

module.exports = setupPrintJobsRoutes;
