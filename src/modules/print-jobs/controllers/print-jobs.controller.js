function sendJson(res, promise, successStatus = 200) {
    promise
        .then((result) => res.status(successStatus).json(result))
        .catch((error) => {
            const status = error.status || 500;
            if (status >= 500) console.error('Print jobs API error:', error);
            res.status(status).json({ error: error.message || 'Print jobs API error' });
        });
}

const PRINT_JOB_STATUS = Object.freeze({
    COMPLETED: 'COMPLETED',
    FAILED: 'FAILED',
});

function getUploadedPrintJobFilePath(file) {
    if (!file) return null;
    return `/uploads/print-jobs/${file.filename ? file.path.split(/[\\/]/).slice(-2).join('/') : ''}`;
}

function parseRequestPayload(payload) {
    if (!payload || typeof payload !== 'string') return payload;
    try {
        return JSON.parse(payload);
    } catch (error) {
        return payload;
    }
}

function createPrintJobsController({ printJobsService, printJobAlertsService }) {
    function listDepartments(req, res) {
        sendJson(res, printJobsService.listDepartments());
    }

    function listClients(req, res) {
        sendJson(res, printJobsService.listClients());
    }

    function createClient(req, res) {
        sendJson(res, printJobsService.createClient(req.body), 201);
    }

    function getClient(req, res) {
        sendJson(
            res,
            printJobsService.getClient(req.params.clientId).then((client) => {
                if (!client) {
                    const error = new Error('Nie znaleziono klienta druku');
                    error.status = 404;
                    throw error;
                }
                return client;
            }),
        );
    }

    function listClientJobs(req, res) {
        sendJson(res, printJobsService.listJobsForClient(req.params.clientId));
    }

    function listJobs(req, res) {
        sendJson(
            res,
            printJobsService.listJobs({
                departmentId: req.query.departmentId,
                clientId: req.query.clientId,
            }),
        );
    }

    function createJob(req, res) {
        sendJson(
            res,
            printJobsService.createJob({
                departmentId: req.body.departmentId,
                printClientId: req.body.printClientId,
                skuCode: req.body.skuCode,
                quantity: req.body.quantity,
                productName: req.body.productName,
                filePath: getUploadedPrintJobFilePath(req.file) || req.body.filePath,
                isColor: req.body.isColor,
                printSize: req.body.printSize,
                payload: parseRequestPayload(req.body.payload),
            }),
            201,
        );
    }

    function updateJobStatus(req, res) {
        sendJson(
            res,
            printJobsService.updateJobStatus({
                jobId: req.params.jobId,
                status: req.body.status,
            }),
        );
    }

    function deleteClient(req, res) {
        sendJson(
            res,
            printJobsService.deleteClient(req.params.clientId).then((result) => {
                if (!result) {
                    const error = new Error('Nie znaleziono klienta druku');
                    error.status = 404;
                    throw error;
                }
                return result;
            }),
        );
    }

    function listStatuses(req, res) {
        sendJson(res, printJobsService.listStatuses());
    }

    function sendTestAlertMail(req, res) {
        if (!printJobAlertsService) {
            res.status(202).json({
                success: false,
                demo: true,
                message: 'To jest wersja testowa. Aby wysyłać maile, skonfiguruj klienta SMTP.',
            });
            return;
        }

        sendJson(res, printJobAlertsService.sendTestMail());
    }

    function claimJobs(req, res) {
        sendJson(res, printJobsService.claimJobs(req.query.apiKey || req.query.api_key));
    }

    function completeJob(req, res) {
        sendJson(
            res,
            printJobsService.updateJobStatus({
                jobId: req.params.jobId,
                status: PRINT_JOB_STATUS.COMPLETED,
                apiKey: req.query.apiKey || req.query.api_key || req.body.apiKey || req.body.api_key,
            }),
        );
    }

    function failJob(req, res) {
        sendJson(
            res,
            printJobsService.updateJobStatus({
                jobId: req.params.jobId,
                status: PRINT_JOB_STATUS.FAILED,
                apiKey: req.query.apiKey || req.query.api_key || req.body.apiKey || req.body.api_key,
            }),
        );
    }

    return {
        claimJobs,
        completeJob,
        createClient,
        deleteClient,
        createJob,
        failJob,
        getClient,
        listClientJobs,
        listClients,
        listDepartments,
        listJobs,
        listStatuses,
        sendTestAlertMail,
        updateJobStatus,
    };
}

module.exports = createPrintJobsController;
