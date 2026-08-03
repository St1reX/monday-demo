function sendResponse(res, promise, { apiAuthService, context } = {}) {
    promise
        .then((result) => {
            apiAuthService?.logRequest?.(context, 'success');
            res.json(result);
        })
        .catch((error) => {
            apiAuthService?.logRequest?.(context, 'error');
            if (error.details) {
                res.status(error.status || 500).json({ error: error.message, details: error.details });
                return;
            }
            res.status(error.status || 500).json({ error: error.message || 'Internal server error' });
        });
}

function createDriverApiController({ apiAuthService, driverApiService }) {
    function requestContext(req) {
        return {
            endpoint: req.originalUrl,
            ip: req.ip,
            method: req.method,
        };
    }

    function authenticate(req, res, next) {
        const providedApiKey =
            req.query.driverApiKey ||
            req.query.driver_api_key ||
            req.body?.driverApiKey ||
            req.body?.driver_api_key;
        const error = apiAuthService.authenticateApiKeyValue(providedApiKey, requestContext(req));
        if (error) return res.status(401).json({ error });
        next();
    }

    function sessionUserId(req) {
        const userId = Number(req.session?.user?.id);
        return Number.isFinite(userId) && userId > 0 ? userId : null;
    }

    function listActiveJobs(req, res) {
        sendResponse(res, driverApiService.listActiveJobs(), {
            apiAuthService,
            context: requestContext(req),
        });
    }

    function getPalletDetails(req, res) {
        sendResponse(res, driverApiService.getPalletDetails(req.params.palletId), {
            apiAuthService,
            context: requestContext(req),
        });
    }

    function pickupPallet(req, res) {
        sendResponse(res, driverApiService.pickupPallet(req.params.palletId, {
            userId: sessionUserId(req),
        }), {
            apiAuthService,
            context: requestContext(req),
        });
    }

    function deliverPallet(req, res) {
        sendResponse(res, driverApiService.deliverPallet(req.params.palletId, {
            userId: sessionUserId(req),
        }), {
            apiAuthService,
            context: requestContext(req),
        });
    }

    function getApiKeys(req, res) {
        res.json(apiAuthService.getApiKeys());
    }

    function getApiLogs(req, res) {
        res.json(apiAuthService.getApiLogs());
    }

    function regenerateApiKey(req, res) {
        res.json(apiAuthService.regenerateApiKey());
    }

    return {
        authenticate,
        deliverPallet,
        getApiKeys,
        getApiLogs,
        getPalletDetails,
        listActiveJobs,
        pickupPallet,
        regenerateApiKey,
    };
}

module.exports = createDriverApiController;
