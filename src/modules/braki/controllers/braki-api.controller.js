function createBrakiApiController({ brakiApiService }) {
    function getRequestContext(req) {
        return {
            endpoint: req.originalUrl,
            ip: req.ip,
            method: req.method,
        };
    }

    function getCurrentUserDepartment(req) {
        return req.session?.user?.access?.departments?.[0]?.departmentSlug || 'progi';
    }

    function authenticateApiKey(req, res, next) {
        const error = brakiApiService.authenticateApiKey(
            req.headers.authorization,
            getRequestContext(req),
        );
        if (error) return res.status(401).json({ error });
        next();
    }

    function authenticateApiKeyFromQuery(req, res, next) {
        const error = brakiApiService.authenticateApiKeyValue(
            req.query.brakiApiKey ||
                req.query.braki_api_key,
            getRequestContext(req),
        );
        if (error) return res.status(401).json({ error });
        next();
    }

    function parseProductData(productData) {
        const decodedProductData = decodeURIComponent(String(productData || ''));

        return decodedProductData
            .split(/[,;|\n\r]+/)
            .map((item) => item.trim())
            .filter(Boolean)
            .map((item) => {
                const separatorIndex = item.lastIndexOf('x');

                if (separatorIndex === -1) {
                    return {
                        raw: item,
                        error: 'Missing quantity separator',
                    };
                }

                const skuCode = item.slice(0, separatorIndex).trim();
                const quantity = Number.parseInt(item.slice(separatorIndex + 1), 10);

                if (!skuCode || !Number.isFinite(quantity) || quantity <= 0) {
                    return {
                        raw: item,
                        error: 'Invalid product format',
                    };
                }

                return { skuCode, quantity };
            });
    }

    function addShortage(req, res) {
        const input = req.method === 'GET' || req.method === 'HEAD' ? req.query : req.body;
        const requestContext = getRequestContext(req);

        const products = parseProductData(input.productData);

        if (!products.length) {
            brakiApiService.logFailedRequest(requestContext);
            return res.status(400).json({
                error: 'Missing required field: productData',
                expectedFormat: 'SKUxquantity|SKUxquantity',
            });
        }

        const invalidProducts = products.filter((product) => product.error);

        if (invalidProducts.length) {
            brakiApiService.logFailedRequest(requestContext);
            return res.status(400).json({
                error: 'Invalid productData format',
                expectedFormat: 'SKUxquantity|SKUxquantity',
                invalidProducts,
            });
        }

        if (products.length > 100) {
            brakiApiService.logFailedRequest(requestContext);
            return res.status(400).json({
                error: 'Too many products',
                maxProducts: 100,
            });
        }

        brakiApiService.addShortages(
            requestContext,
            {
                products,
                orderId: input.orderId || input.order_id,
            },
            (error, result) => {
                if (error) {
                    if (error.code === 'PRODUCT_NOT_FOUND') {
                        return res.status(404).json(error.payload || { error: 'Product not found' });
                    }
                    if (error.code === 'RECENT_SHORTAGE_DUPLICATE') {
                        return res.status(409).json(error.payload || {
                            message: 'Nie dodano braku, bo taki wpis istnieje już z ostatnich 24 godzin.',
                        });
                    }
                    return res.status(500).json({ error: 'Failed to save shortages' });
                }

                res.json(result);
            },
        );
    }

    function getBrakiOrders(req, res) {
        brakiApiService.getBrakiOrders(
            { department: req.query.department || req.query.dept || getCurrentUserDepartment(req) },
            (error, orders) => {
                if (error) return res.status(500).json({ error: 'Database error' });
                res.json(orders || []);
            },
        );
    }

    function addBrakiOrder(req, res) {
        const clientIp = req.ip || req.connection.remoteAddress;
        brakiApiService.addBrakiOrder(
            {
                department: req.query.department || req.query.dept || req.body?.department,
                order: req.body,
                allowDuplicate: Boolean(req.body?.allowDuplicate),
                clientIp,
                modifiedBy: req.session?.user?.username || req.session?.user?.realName || clientIp,
            },
            (error, result) => {
                if (!error) return res.status(201).json(result);
                if (error.code === 'INVALID_ORDER') {
                    return res.status(400).json({ error: 'Invalid shortage data' });
                }
                if (error.code === 'RECENT_SHORTAGE_DUPLICATE') {
                    return res.status(409).json(error.payload || {
                        message: 'Nie dodano braku, bo taki wpis istnieje już z ostatnich 24 godzin.',
                    });
                }
                res.status(500).json({ error: 'Database error' });
            },
        );
    }

    function patchBrakiOrder(req, res) {
        const { field, value, timestamp, clientId } = req.body || {};
        if (!req.params.id || !field) {
            return res.status(400).json({ error: 'Missing required parameters: id, field' });
        }

        brakiApiService.patchBrakiOrder(
            {
                department: req.query.department || req.query.dept || req.body?.department,
                orderId: req.params.id,
                field,
                value,
                timestamp,
                clientId,
                modifiedBy:
                    req.session?.user?.username ||
                    req.session?.user?.realName ||
                    req.ip ||
                    req.connection.remoteAddress,
            },
            (error, result) => {
                if (!error) return res.json(result);
                if (error.code === 'NOT_FOUND') return res.status(404).json({ error: 'Shortage not found' });
                if (error.code === 'CONFLICT') return res.status(409).json(error.payload);
                res.status(500).json({ error: 'Database error' });
            },
        );
    }

    function moveBrakiOrderDepartment(req, res) {
        brakiApiService.moveBrakiOrderDepartment(
            {
                department: req.query.department || req.query.dept || req.body?.fromDepartment,
                orderId: req.params.id,
                toDepartment: req.body?.toDepartment,
                modifiedBy:
                    req.session?.user?.username ||
                    req.session?.user?.realName ||
                    req.ip ||
                    req.connection.remoteAddress,
            },
            (error, result) => {
                if (!error) return res.json(result);
                if (error.code === 'INVALID_INPUT' || error.code === 'SAME_DEPARTMENT') {
                    return res.status(400).json({ error: error.message || 'Invalid department change' });
                }
                if (error.code === 'NOT_FOUND') return res.status(404).json({ error: 'Shortage not found' });
                res.status(500).json({ error: 'Database error' });
            },
        );
    }

    function getApiKeys(req, res) {
        res.json(brakiApiService.getApiKeys());
    }

    function regenerateApiKey(req, res) {
        res.json(brakiApiService.regenerateApiKey());
    }

    function getApiLogs(req, res) {
        res.json(brakiApiService.getApiLogs());
    }

    return {
        addBrakiOrder,
        addShortage,
        authenticateApiKey,
        authenticateApiKeyFromQuery,
        getBrakiOrders,
        getApiKeys,
        getApiLogs,
        moveBrakiOrderDepartment,
        patchBrakiOrder,
        regenerateApiKey,
    };
}

module.exports = createBrakiApiController;
