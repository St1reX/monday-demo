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

function createWarehouseExternalApiController({ apiAuthService, warehouseExternalApiService }) {
    function sessionUserId(req) {
        const userId = Number(req.session?.user?.id);
        return Number.isFinite(userId) && userId > 0 ? userId : null;
    }

    function requestContext(req) {
        return {
            endpoint: req.originalUrl,
            ip: req.ip,
            method: req.method,
        };
    }

    function authenticate(req, res, next) {
        const providedApiKey =
            req.query.magazynApiKey ||
            req.query.magazyn_api_key ||
            req.body?.magazynApiKey ||
            req.body?.magazyn_api_key;
        const error = apiAuthService.authenticateApiKeyValue(providedApiKey, requestContext(req));
        if (error) return res.status(401).json({ error });
        next();
    }

    function listReadyOrders(req, res) {
        sendResponse(res, warehouseExternalApiService.listReadyOrders(), {
            apiAuthService,
            context: requestContext(req),
        });
    }

    function claimOrder(req, res) {
        sendResponse(res, warehouseExternalApiService.claimOrder(req.params.id, {
            ...req.query,
            ...req.body,
            userId: sessionUserId(req),
        }), {
            apiAuthService,
            context: requestContext(req),
        });
    }

    function getOrderDetails(req, res) {
        sendResponse(res, warehouseExternalApiService.getOrderDetails(req.params.id), {
            apiAuthService,
            context: requestContext(req),
        });
    }

    function updateItemsStatus(req, res) {
        sendResponse(res, warehouseExternalApiService.updateItemsStatus(req.params.id, req.body?.items, {
            ...req.query,
            ...req.body,
        }), {
            apiAuthService,
            context: requestContext(req),
        });
    }

    function markItemsCollected(req, res) {
        sendResponse(
            res,
            warehouseExternalApiService.updateItemsStatus(
                req.params.id,
                warehouseExternalApiService.itemIdsToStatusPayload(
                    req.body?.itemIds || req.body?.items,
                    'COLLECTED',
                    req.body || {},
                ),
                {
                    ...req.query,
                    ...req.body,
                },
            ),
            {
                apiAuthService,
                context: requestContext(req),
            },
        );
    }

    function markItemsNotCollected(req, res) {
        sendResponse(
            res,
            warehouseExternalApiService.updateItemsStatus(
                req.params.id,
                warehouseExternalApiService.itemIdsToStatusPayload(
                    req.body?.itemIds || req.body?.items,
                    'NOT_COLLECTED',
                    req.body || {},
                ),
                {
                    ...req.query,
                    ...req.body,
                },
            ),
            {
                apiAuthService,
                context: requestContext(req),
            },
        );
    }

    function finishCollecting(req, res) {
        sendResponse(res, warehouseExternalApiService.finishCollecting(req.params.id, {
            userId: sessionUserId(req),
        }), {
            apiAuthService,
            context: requestContext(req),
        });
    }

    function saveWarehousePalletWeights(req, res) {
        sendResponse(res, warehouseExternalApiService.saveWarehousePalletWeights(
            req.params.id,
            req.body?.pallets,
            {
                ...req.query,
                ...req.body,
            },
        ), {
            apiAuthService,
            context: requestContext(req),
        });
    }

    function createPackage(req, res) {
        sendResponse(res, warehouseExternalApiService.createPackage(req.params.id, req.body || {}, {
            ...req.query,
            ...req.body,
        }), {
            apiAuthService,
            context: requestContext(req),
        });
    }

    function finishPackage(req, res) {
        sendResponse(res, warehouseExternalApiService.finishPackage(
            req.params.id,
            req.params.packageId,
            req.body || {},
            {
                ...req.query,
                ...req.body,
            },
        ), {
            apiAuthService,
            context: requestContext(req),
        });
    }

    function getApiKeys(req, res) {
        res.json(apiAuthService.getApiKeys());
    }

    function regenerateApiKey(req, res) {
        res.json(apiAuthService.regenerateApiKey());
    }

    function getApiLogs(req, res) {
        res.json(apiAuthService.getApiLogs());
    }

    return {
        authenticate,
        claimOrder,
        createPackage,
        finishCollecting,
        finishPackage,
        getApiKeys,
        getApiLogs,
        getOrderDetails,
        listReadyOrders,
        markItemsCollected,
        markItemsNotCollected,
        saveWarehousePalletWeights,
        regenerateApiKey,
        updateItemsStatus,
    };
}

module.exports = createWarehouseExternalApiController;
