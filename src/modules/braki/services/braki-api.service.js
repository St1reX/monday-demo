const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const createRelationalBrakiShortagesService = require('./relational-braki-shortages.service');
const { SHORTAGE_STATUS } = require('../../../shared/constants/statuses.constants');
const {
    getStatusCode,
    getStatusLabel,
} = require('../../statuses/workflow-statuses.service');
const { getProductAssigneeName } = require('../../products/product-assignee.mapper');

const DEPARTMENTS = ['progi', 'blotniki', 'ss', 'opaski'];
const DEFAULT_SHORTAGE_QUANTITY = 1;
const RECENT_SHORTAGE_WINDOW_MS = 24 * 60 * 60 * 1000;

function createServiceError(code, cause, payload) {
    const error = new Error(code);
    error.code = code;
    error.cause = cause;
    error.payload = payload;
    return error;
}

function createProductNotFoundError(missingProducts) {
    const missing = Array.isArray(missingProducts) ? missingProducts : [missingProducts];
    return createServiceError('PRODUCT_NOT_FOUND', null, {
        error: 'Product not found',
        missingProducts: missing.filter(Boolean),
    });
}

function createRecentShortageDuplicateError(duplicates) {
    const duplicateList = Array.isArray(duplicates) ? duplicates : [duplicates].filter(Boolean);
    const labels = duplicateList
        .map((duplicate) => [duplicate.skuCode, duplicate.productName].filter(Boolean).join(' - '))
        .filter(Boolean);
    const productText = labels.length === 1
        ? `produktu ${labels[0]}`
        : `produktów ${labels.join(', ')}`;
    return createServiceError('RECENT_SHORTAGE_DUPLICATE', null, {
        message: `Nie dodano braku, bo dla ${productText} istnieje już aktywne zgłoszenie albo wpis archiwalny z ostatnich 24 godzin.`,
        duplicates: duplicateList,
    });
}

function normalizeText(value) {
    if (value === null || value === undefined) return null;
    const normalized = String(value).trim();
    return normalized.length ? normalized : null;
}

function getShortageVersion(shortage) {
    const shortageUpdatedAt = shortage?.updatedAt instanceof Date
        ? shortage.updatedAt
        : shortage?.updatedAt
            ? new Date(shortage.updatedAt)
            : null;
    const productUpdatedAt = shortage?.product?.updatedAt instanceof Date
        ? shortage.product.updatedAt
        : shortage?.product?.updatedAt
            ? new Date(shortage.product.updatedAt)
            : null;
    const timestamps = [shortageUpdatedAt, productUpdatedAt]
        .filter((date) => date && !Number.isNaN(date.getTime()))
        .map((date) => date.getTime());

    return timestamps.length ? Math.max(...timestamps) : 0;
}

function parseShortageActivityDate(value) {
    if (!value) return null;
    if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;

    if (typeof value === 'number' || /^\d+$/.test(String(value).trim())) {
        const numericDate = new Date(Number(value));
        if (!Number.isNaN(numericDate.getTime())) return numericDate;
    }

    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
}

function getDuplicateActivityDate(shortage) {
    return (
        parseShortageActivityDate(shortage?.archivedAt) ||
        parseShortageActivityDate(shortage?.timestamp) ||
        parseShortageActivityDate(shortage?.updatedAt)
    );
}

function toLegacyBrakiOrder(shortage) {
    const product = shortage.product || {};
    const lastModified = getShortageVersion(shortage);
    const productName = product.model || shortage.productName || '';
    const skuCode = product.skuCode || shortage.skuCode || '';
    const dimension = product && product.dimension !== undefined && product.dimension !== null
        ? product.dimension
        : shortage.dimension || '';
    const sourceDetails = product.sourceDetails && typeof product.sourceDetails === 'object'
        ? { ...product.sourceDetails }
        : {};
    const productPhotos = Array.isArray(sourceDetails.productPhotos) ? sourceDetails.productPhotos : [];
    if (product.imagePath) {
        sourceDetails.productPhotos = [...new Set([product.imagePath, ...productPhotos])];
    }

    return {
        id: shortage.shortageId || shortage.orderId || String(shortage.id),
        shortageId: shortage.shortageId,
        orderId: shortage.orderId || shortage.shortageId,
        Nazwa: productName,
        Model: productName,
        SKU: skuCode,
        Wymiar: dimension,
        Sztuki: shortage.quantity || DEFAULT_SHORTAGE_QUANTITY,
        'Do kogo': getProductAssigneeName(product),
        StatusCode: getStatusCode(shortage),
        Status: getStatusLabel(shortage),
        Kategoria: '',
        Laser: shortage.laser?.name || 'brak',
        Uwagi: shortage.reason || '',
        imagePath: shortage.imagePath || '',
        productImagePath: product.imagePath || '',
        sourceDetails,
        'Data dodania': shortage.timestamp || undefined,
        createdBy: shortage.createdBy,
        createdByNick: shortage.createdByNick,
        lastModified,
        department: shortage.department?.slug,
    };
}

function createBrakiApiService({
    db,
    brakiBroadcast,
    baseDir,
    printJobsService,
}) {
    const prisma = db.prisma;
    const relationalBrakiShortagesService = createRelationalBrakiShortagesService({ db });
    let brakiApiKey = '';
    let brakiApiLogs = [];
    let brakiApiKeysWriteInProgress = false;
    let brakiApiKeysDirty = false;
    let brakiApiLogWriteInProgress = false;
    let brakiApiLogsDirty = false;
    let brakiApiKeysLastWriteError = null;
    let brakiApiLogsLastWriteError = null;

    function apiKeysPath() {
        return path.join(baseDir, 'data', 'braki-api-keys.json');
    }

    function apiLogsPath() {
        return path.join(baseDir, 'data', 'braki-api-logs.json');
    }

    function generateApiKey() {
        return `ak_${crypto.randomBytes(18).toString('hex')}`;
    }

    function createInitialApiKey() {
        return generateApiKey();
    }

    function normalizeStoredApiKey(value) {
        if (typeof value === 'string' && value.startsWith('ak_')) {
            return value;
        }

        if (value && typeof value === 'object') {
            if (typeof value.brakiApiKey === 'string' && value.brakiApiKey.startsWith('ak_')) {
                return value.brakiApiKey;
            }

        }

        return '';
    }

    function saveApiKeys() {
        if (brakiApiKeysWriteInProgress) {
            brakiApiKeysDirty = true;
            return;
        }

        brakiApiKeysWriteInProgress = true;
        brakiApiKeysDirty = false;
        const serializedKeys = JSON.stringify({ brakiApiKey }, null, 2);

        fs.writeFile(apiKeysPath(), serializedKeys, (error) => {
            brakiApiKeysWriteInProgress = false;
            if (error) {
                brakiApiKeysLastWriteError = error.message;
                console.error('Error saving API keys:', error);
            } else {
                brakiApiKeysLastWriteError = null;
            }
            if (brakiApiKeysDirty) saveApiKeys();
        });
    }

    async function loadApiKeys() {
        let shouldPersistNormalizedKey = false;

        try {
            const storedKeys = JSON.parse(await fs.promises.readFile(apiKeysPath(), 'utf8'));
            brakiApiKey = normalizeStoredApiKey(storedKeys);
            shouldPersistNormalizedKey = Boolean(
                brakiApiKey &&
                    !(
                        storedKeys &&
                        typeof storedKeys === 'object' &&
                        storedKeys.brakiApiKey === brakiApiKey
                    ),
            );
        } catch (error) {
            if (error.code === 'ENOENT') {
                brakiApiKey = createInitialApiKey();
                saveApiKeys();
                return;
            }
            console.error('Error loading API keys:', error);
            brakiApiKey = createInitialApiKey();
            shouldPersistNormalizedKey = true;
        }

        if (!brakiApiKey) {
            brakiApiKey = createInitialApiKey();
            shouldPersistNormalizedKey = true;
        }

        if (shouldPersistNormalizedKey) saveApiKeys();
    }

    async function loadApiLogs() {
        try {
            brakiApiLogs = JSON.parse(await fs.promises.readFile(apiLogsPath(), 'utf8'));
        } catch (error) {
            if (error.code !== 'ENOENT') {
                console.error('Error loading API logs:', error);
            }
            brakiApiLogs = [];
        }
    }

    function flushApiLogs() {
        if (brakiApiLogWriteInProgress) {
            brakiApiLogsDirty = true;
            return;
        }

        brakiApiLogWriteInProgress = true;
        brakiApiLogsDirty = false;
        const serializedLogs = JSON.stringify(brakiApiLogs, null, 2);

        fs.writeFile(apiLogsPath(), serializedLogs, (error) => {
            brakiApiLogWriteInProgress = false;
            if (error) {
                brakiApiLogsLastWriteError = error.message;
                console.error('Error saving API logs:', error);
            } else {
                brakiApiLogsLastWriteError = null;
            }
            if (brakiApiLogsDirty) flushApiLogs();
        });
    }

    function logApiCall(method, endpoint, status, ip, department = null) {
        brakiApiLogs.unshift({
            timestamp: new Date().toISOString(),
            method,
            endpoint,
            status,
            ip,
            department,
        });
        if (brakiApiLogs.length > 1000) brakiApiLogs = brakiApiLogs.slice(0, 1000);

        flushApiLogs();
    }

    function logRequest(context, status) {
        logApiCall(context.method, context.endpoint, status, context.ip);
    }

    function authenticateApiKey(authHeader, context) {
        if (!authHeader || !authHeader.startsWith('Bearer ')) {
            logRequest(context, 'error');
            return 'Missing or invalid authorization header';
        }
        return null;
    }

    function authenticateApiKeyValue(providedApiKey, context) {
        if (!providedApiKey) {
            logRequest(context, 'error');
            return 'Missing Braki API key';
        }
        if (providedApiKey !== brakiApiKey) {
            logRequest(context, 'error');
            return 'Invalid Braki API key';
        }
        return null;
    }

    function normalizeSKU(value) {
        return String(value || '').trim();
    }

    function normalizeSkuForLookup(value) {
        return normalizeSKU(value).toUpperCase();
    }

    function normalizeDepartment(value) {
        const department = String(value || '').trim().toLowerCase();
        return DEPARTMENTS.includes(department) ? department : 'progi';
    }

    async function findRecentShortageDuplicates(skuCodes) {
        const normalizedSkus = [...new Set(
            (Array.isArray(skuCodes) ? skuCodes : [skuCodes])
                .map(normalizeSkuForLookup)
                .filter(Boolean),
        )];
        if (!normalizedSkus.length) return [];

        const cutoff = new Date(Date.now() - RECENT_SHORTAGE_WINDOW_MS);
        const shortages = await prisma.brakiShortage.findMany({
            where: {
                skuCode: { in: normalizedSkus },
                OR: [{ isArchived: false }, { isArchived: true }],
            },
            orderBy: [{ isArchived: 'asc' }, { updatedAt: 'desc' }],
            select: {
                shortageId: true,
                orderId: true,
                skuCode: true,
                productName: true,
                isArchived: true,
                archivedAt: true,
                timestamp: true,
                updatedAt: true,
                department: { select: { slug: true, name: true } },
            },
        });

        const latestBySku = new Map();
        shortages.forEach((shortage) => {
            const sku = normalizeSkuForLookup(shortage.skuCode);
            if (!sku) return;

            const lastSeenAt = getDuplicateActivityDate(shortage);
            const isDuplicate = !shortage.isArchived || (lastSeenAt && lastSeenAt >= cutoff);
            if (!isDuplicate) return;

            const previousDuplicate = latestBySku.get(sku);
            if (previousDuplicate) {
                const previousIsActive = previousDuplicate.isArchived === false;
                const currentIsActive = !shortage.isArchived;
                const previousTime = parseShortageActivityDate(previousDuplicate.lastSeenAt)?.getTime() || 0;
                const currentTime = lastSeenAt?.getTime?.() || 0;

                if (previousIsActive || (!currentIsActive && previousTime >= currentTime)) {
                    return;
                }
            }

            latestBySku.set(sku, {
                shortageId: shortage.shortageId,
                orderId: shortage.orderId,
                skuCode: shortage.skuCode,
                productName: shortage.productName,
                isArchived: Boolean(shortage.isArchived),
                department: shortage.department?.slug || null,
                departmentName: shortage.department?.name || shortage.department?.slug || null,
                lastSeenAt,
            });
        });

        return [...latestBySku.values()];
    }

    function getOrdersViewPage(department) {
        return `${department}-braki`;
    }

    function getSourceDetail(product, key) {
        return product?.sourceDetails && typeof product.sourceDetails === 'object'
            ? product.sourceDetails[key]
            : undefined;
    }

    async function getSKUProduct(skuCode) {
        const normalizedSKU = normalizeSKU(skuCode);
        if (!normalizedSKU) return null;

        const product = await prisma.product.findUnique({
            where: {
                skuCode: normalizedSKU,
            },
            include: {
                department: {
                    select: {
                        id: true,
                        name: true,
                        slug: true,
                        shortcut: true,
                    },
                },
                assignedTo: {
                    select: {
                        username: true,
                    },
                },
            },
        });

        if (!product || !product.department) return null;

        return {
            SKU: product.skuCode,
            Model: product.model,
            assignedTo: getProductAssigneeName(product),
            'szt.': product.dimension || getSourceDetail(product, 'szt.') || '',
            department: product.department,
        };
    }

    function normalizeQuantity(quantity) {
        const parsedQuantity = Number.parseInt(quantity || DEFAULT_SHORTAGE_QUANTITY, 10);
        return Number.isFinite(parsedQuantity) && parsedQuantity > 0
            ? parsedQuantity
            : DEFAULT_SHORTAGE_QUANTITY;
    }

    function saveShortageLog(department, orderId, orderData) {
        return relationalBrakiShortagesService.upsertShortageFromOrder({
            departmentSlug: department,
            order: {
                ...orderData,
                id: orderId,
                reason: 'Brak na magazynie',
                timestamp: new Date().toISOString(),
            },
            source: 'Braki',
            isArchived: false,
        });
    }

    function shouldCreatePrintJobForDepartment(department) {
        return normalizeDepartment(department) === 'ss';
    }

    function addShortage(
        context,
        { skuCode, model, quantity, orderId: requestedOrderId },
        callback,
    ) {
        getSKUProduct(skuCode)
            .then((skuProduct) => {
                if (!skuProduct) {
                    throw createProductNotFoundError({
                        skuCode: normalizeSKU(skuCode),
                        quantity: normalizeQuantity(quantity),
                    });
                }

                const normalizedQuantity = normalizeQuantity(quantity);
                const normalizedSKU = normalizeSKU(skuCode);

                const productModel = model || skuProduct?.Model || '';
                const productAssignedTo = skuProduct?.assignedTo || '';
                const productSize = skuProduct?.['szt.'] || '';
                const department = skuProduct?.department?.slug || 'progi';

                return findRecentShortageDuplicates([normalizedSKU]).then((duplicates) => {
                    if (duplicates.length) throw createRecentShortageDuplicateError(duplicates);
                    return { productModel, productAssignedTo, productSize, department, normalizedQuantity, normalizedSKU };
                });
            })
            .then(({
                productModel,
                productAssignedTo,
                productSize,
                department,
                normalizedQuantity,
                normalizedSKU,
            }) => {
                const autoOrderId = requestedOrderId || `API - ${Date.now()} `;
                const orderId = 'uuid_' + Math.random().toString(36).substring(2, 11);
                const orderData = {
                    id: orderId,
                    Nazwa: productModel,
                    SKU: normalizedSKU,
                    Wymiar: productSize,
                    Sztuki: normalizedQuantity,
                    'Do kogo': productAssignedTo,
                    Kategoria: '',
                    Laser: '',
                    StatusCode: SHORTAGE_STATUS.TODO,
                    'Data dodania': new Date().toISOString().split('T')[0],
                    Uwagi: `Brak na magazynie - Braki order: ${autoOrderId} `,
                    imagePath: '',
                    createdBy: context.ip,
                    createdByNick: 'API',
                    lastModified: Date.now(),
                };

                return saveShortageLog(department, orderId, orderData)
                    .then(() => getBrakiOrderByShortageId(orderId))
                    .then((savedShortage) => {
                        logRequest(context, 'success');

                        const savedOrder = savedShortage ? toLegacyBrakiOrder(savedShortage) : orderData;
                        const response = {
                            success: true,
                            message: 'Shortage added successfully',
                            shortageId: orderId,
                            order: savedOrder,
                        };

                        broadcastBrakiOrderAdded(department, savedOrder, 'API');

                        if (!printJobsService || !shouldCreatePrintJobForDepartment(department)) {
                            return callback(null, response);
                        }

                        return printJobsService
                            .createJobForDepartmentSlug(department, {
                                skuCode: normalizedSKU,
                                productName: productModel,
                                quantity: normalizedQuantity,
                                payload: {
                                    source: 'braki',
                                    shortageId: orderId,
                                    orderId: autoOrderId,
                                    department: department,
                                },
                            })
                            .then((job) => callback(null, { ...response, printJob: job }))
                            .catch((jobError) => {
                                console.error('API: Error creating print job:', jobError);
                                callback(null, {
                                    ...response,
                                    printJobError: jobError.message || 'Failed to create print job',
                                });
                            });
                    })
                    .catch((shortageLogError) => {
                        console.error('API: Error saving to shortage log:', shortageLogError);
                        logRequest(context, 'error');
                        callback(shortageLogError);
                    });
            })
            .catch((error) => {
                logRequest(context, 'error');
                callback(error);
            });
    }

    function addShortageAsync(context, shortageInput) {
        return new Promise((resolve) => {
            addShortage(context, shortageInput, (error, result) => {
                resolve({ error, result, input: shortageInput });
            });
        });
    }

    async function addShortages(context, { products, orderId }, callback) {
        try {
            const productChecks = await Promise.all(
                products.map(async (product) => ({
                    input: product,
                    skuProduct: await getSKUProduct(product.skuCode),
                })),
            );
            const missingProducts = productChecks
                .filter((item) => !item.skuProduct)
                .map((item) => ({
                    skuCode: normalizeSKU(item.input.skuCode),
                    quantity: normalizeQuantity(item.input.quantity),
                }));

            if (missingProducts.length) {
                logRequest(context, 'error');
                return callback(createProductNotFoundError(missingProducts));
            }

            const duplicates = await findRecentShortageDuplicates(
                products.map((product) => product.skuCode),
            );
            if (duplicates.length) {
                logRequest(context, 'error');
                return callback(createRecentShortageDuplicateError(duplicates));
            }

            const results = [];

            for (const product of products) {
                const shortageResult = await addShortageAsync(context, {
                    skuCode: product.skuCode,
                    quantity: product.quantity,
                    orderId,
                });

                results.push(shortageResult);
            }

            const added = results.filter((item) => !item.error).map((item) => item.result);

            const failed = results
                .filter((item) => item.error)
                .map((item) => ({
                    skuCode: item.input.skuCode,
                    quantity: item.input.quantity,
                    error: item.error.code || item.error.message || 'UNKNOWN_ERROR',
                }));

            callback(null, {
                success: failed.length === 0,
                addedCount: added.length,
                failedCount: failed.length,
                added,
                failed,
            });
        } catch (error) {
            callback(error);
        }
    }

    function getBrakiOrders({ department } = {}, callback) {
        const normalizedDepartment = normalizeText(department)?.toLowerCase();
        const where = {
            isArchived: false,
        };

        if (normalizedDepartment && normalizedDepartment !== 'all') {
            where.department = { slug: normalizeDepartment(normalizedDepartment) };
        }

        prisma.brakiShortage.findMany({
            where,
            orderBy: [{ id: 'desc' }],
            include: {
                department: { select: { slug: true } },
                laser: { select: { name: true } },
                workflowStatus: true,
                product: {
                    select: {
                        id: true,
                        skuCode: true,
                        model: true,
                        dimension: true,
                        updatedAt: true,
                        imagePath: true,
                        sourceDetails: true,
                        assignedTo: { select: { username: true } },
                    },
                },
            },
        })
            .then((shortages) => callback(null, shortages.map(toLegacyBrakiOrder)))
            .catch((error) => callback(createServiceError('FETCH_BRAKI_ORDERS', error)));
    }

    function getBrakiOrderByShortageId(shortageId) {
        return prisma.brakiShortage.findUnique({
            where: { shortageId },
            include: {
                department: { select: { slug: true } },
                laser: { select: { name: true } },
                workflowStatus: true,
                product: {
                    select: {
                        id: true,
                        skuCode: true,
                        model: true,
                        dimension: true,
                        updatedAt: true,
                        imagePath: true,
                        sourceDetails: true,
                        assignedTo: { select: { username: true } },
                    },
                },
            },
        });
    }

    function broadcastBrakiChange(department, tab, data, options = {}) {
        brakiBroadcast.broadcastViewUpdate(getOrdersViewPage(department), tab, data, options);
        brakiBroadcast.broadcastViewUpdate('all-braki', 'all', data, options);
    }

    function broadcastLaserChange(data, options = {}) {
        brakiBroadcast.broadcastViewUpdate('laser', 'all', data, options);
    }

    function broadcastBrakiOrderAdded(department, order, modifiedBy) {
        const tab = `braki_orders_${department}`;
        const orderId = order.id;
        broadcastBrakiChange(department, tab, {
            type: 'delta_update',
            action: 'order_added',
            tab,
            orderId,
            order,
            timestamp: order.lastModified,
            modifiedBy,
        });
        brakiBroadcast.broadcastShortageAdded(department, orderId, order);
    }

    function addBrakiOrder({ department = 'progi', order, allowDuplicate = false, clientIp, modifiedBy }, callback) {
        if (!order || typeof order !== 'object' || Array.isArray(order)) {
            return callback(createServiceError('INVALID_ORDER'));
        }

        const normalizedDepartment = normalizeDepartment(department);
        const orderId = normalizeText(order.id) || `ID_${Math.random().toString(36).slice(2, 11)}_${Date.now()}`;
        const now = Date.now();
        const normalizedSKU = normalizeSKU(order.SKU || order.sku || order.skuCode);

        getSKUProduct(normalizedSKU)
            .then((skuProduct) => {
                const targetDepartment = skuProduct?.department?.slug || normalizedDepartment;
                const newOrder = {
                    ...order,
                    id: orderId,
                    Nazwa: order.Nazwa || order.Model || order.name || skuProduct?.Model || '',
                    SKU: normalizedSKU || order.SKU || '',
                    Wymiar: order.Wymiar || order.dimension || skuProduct?.['szt.'] || '',
                    'Do kogo': order['Do kogo'] || order.assignedTo || skuProduct?.assignedTo || '',
                    StatusCode: normalizeText(order.StatusCode || order.Status) || SHORTAGE_STATUS.TODO,
                    Sztuki: normalizeQuantity(order.Sztuki),
                    createdBy: order.createdBy || clientIp,
                    createdByNick: order.createdByNick || modifiedBy || clientIp,
                    createdAt: order.createdAt || now,
                    lastModified: order.lastModified || now,
                };

                return findRecentShortageDuplicates([normalizedSKU])
                    .then((duplicates) => {
                        const activeDuplicate = duplicates.find((duplicate) => duplicate?.isArchived === false);
                        if (activeDuplicate || (!allowDuplicate && duplicates.length)) {
                            throw createRecentShortageDuplicateError(duplicates);
                        }
                        return relationalBrakiShortagesService.upsertShortageFromOrder({
                            departmentSlug: targetDepartment,
                            order: newOrder,
                            source: 'manual-braki',
                            isArchived: false,
                        });
                    })
                    .then(() => ({ targetDepartment, newOrder }));
            })
            .then(({ targetDepartment }) => getBrakiOrderByShortageId(orderId).then((savedShortage) => ({
                targetDepartment,
                savedShortage,
            })))
            .then(({ targetDepartment, savedShortage }) => {
                if (!savedShortage) throw createServiceError('SAVE_SHORTAGE');

                const savedOrder = toLegacyBrakiOrder(savedShortage);
                broadcastBrakiOrderAdded(targetDepartment, savedOrder, modifiedBy);

                if (
                    !printJobsService
                    || !savedOrder.SKU
                    || !shouldCreatePrintJobForDepartment(targetDepartment)
                ) {
                    callback(null, { success: true, order: savedOrder });
                    return null;
                }

                return printJobsService
                    .createJobForDepartmentSlug(targetDepartment, {
                        skuCode: savedOrder.SKU,
                        productName: savedOrder.Nazwa,
                        quantity: savedOrder.Sztuki,
                        payload: {
                            source: 'manual-braki',
                            shortageId: orderId,
                            department: targetDepartment,
                        },
                    })
                    .then((printJob) => callback(null, { success: true, order: savedOrder, printJob }))
                    .catch((printJobError) => {
                        console.error('Error creating braki print job:', printJobError);
                        callback(null, {
                            success: true,
                            order: savedOrder,
                            printJobError: printJobError.message || 'Failed to create print job',
                        });
                    });
            })
            .catch((error) => callback(error.code ? error : createServiceError('SAVE_SHORTAGE', error)));
    }

    function patchBrakiOrder(
        { department = 'progi', orderId, field, value, timestamp, clientId, modifiedBy },
        callback,
    ) {
        const normalizedDepartment = normalizeDepartment(department);
        const tab = `braki_orders_${normalizedDepartment}`;

        getBrakiOrderByShortageId(String(orderId))
            .then((shortage) => {
                if (!shortage || shortage.department?.slug !== normalizedDepartment) {
                    throw createServiceError('NOT_FOUND');
                }

                const currentOrder = toLegacyBrakiOrder(shortage);
                const clientTimestamp = Number(timestamp || 0);
                const serverTimestamp = Number(currentOrder.lastModified || 0);

                if (clientTimestamp && serverTimestamp && serverTimestamp > clientTimestamp) {
                    throw createServiceError('CONFLICT', null, {
                        error: 'conflict',
                        serverValue: currentOrder[field],
                        serverTimestamp,
                    });
                }

                const normalizedStatusValue =
                    field === 'Status' ? normalizeText(value)?.toUpperCase() : null;
                const patchedOrder = {
                    ...currentOrder,
                    [field]: value,
                    ...(field === 'Status' ? { StatusCode: normalizedStatusValue || value } : {}),
                    lastModified: Date.now(),
                };
                const statusChanged =
                    field === 'Status' &&
                    String(getStatusCode(shortage) || '') !== String(patchedOrder.StatusCode || '');
                const shouldMarkLaserCut = statusChanged && Boolean(shortage.laserId) && !shortage.cutAt;

                if (field === 'Wymiar') {
                    const productId = shortage.product?.id;
                    if (productId) {
                        return prisma.product
                            .update({
                                where: { id: productId },
                                data: { dimension: normalizeText(value) || '' },
                            })
                            .then(() => getBrakiOrderByShortageId(String(orderId)))
                            .then((savedShortage) => ({
                                currentOrder,
                                savedShortage,
                                patchedOrder: savedShortage ? toLegacyBrakiOrder(savedShortage) : patchedOrder,
                                laserCutMarked: false,
                            }));
                    }
                }

                return relationalBrakiShortagesService
                    .upsertShortageFromOrder({
                        departmentSlug: normalizedDepartment,
                        order: patchedOrder,
                        source: 'manual-braki',
                        isArchived: false,
                    })
                    .then(() => {
                        if (!shouldMarkLaserCut) return getBrakiOrderByShortageId(String(orderId));
                        return prisma.brakiShortage
                            .update({
                                where: { shortageId: String(orderId) },
                                data: { cutAt: new Date() },
                            })
                            .then(() => getBrakiOrderByShortageId(String(orderId)));
                    })
                    .then((savedShortage) => ({
                        currentOrder,
                        savedShortage,
                        patchedOrder,
                        laserCutMarked: shouldMarkLaserCut,
                    }));
            })
            .then(({ savedShortage, patchedOrder, laserCutMarked }) => {
                const savedOrder = savedShortage ? toLegacyBrakiOrder(savedShortage) : patchedOrder;
                const serverTimestamp = savedOrder.lastModified || 0;

                broadcastBrakiChange(
                    normalizedDepartment,
                    tab,
                    {
                        type: 'order_data_changed',
                        page: getOrdersViewPage(normalizedDepartment),
                        tab,
                        orderId,
                        field,
                        modifiedBy,
                        serverTimestamp,
                        sourceClientId: clientId,
                    },
                    { excludeClientId: clientId },
                );

                if (field === 'Status') {
                    broadcastBrakiChange(
                        normalizedDepartment,
                        tab,
                        {
                        type: 'statusUpdate',
                        tab,
                        orderId,
                        value: savedOrder.StatusCode || value,
                        timestamp: serverTimestamp,
                            department: normalizedDepartment,
                            sourceClientId: clientId,
                        },
                        { excludeClientId: clientId },
                    );
                }

                if (field === 'Laser') {
                    broadcastLaserChange({
                        type: 'laser_assignment_changed',
                        tab,
                        orderId,
                        laser: value,
                        modifiedBy,
                        order: savedOrder,
                    });
                    brakiBroadcast.broadcastLaserUpdate({
                        type: 'laser_assignment_changed',
                        department: normalizedDepartment,
                        orderId,
                    });
                }

                if (laserCutMarked) {
                    broadcastLaserChange({
                        type: 'laser_order_status_changed',
                        tab,
                        orderId,
                        value: savedOrder.StatusCode || value,
                        timestamp: serverTimestamp,
                        department: normalizedDepartment,
                        order: savedOrder,
                        sourceClientId: clientId,
                    });
                    brakiBroadcast.broadcastLaserUpdate({
                        type: 'laser_order_status_changed',
                        department: normalizedDepartment,
                        orderId,
                    });
                }

                callback(null, {
                    success: true,
                    orderId,
                    field,
                    value: field === 'Status' ? savedOrder.StatusCode : value,
                    serverTimestamp,
                    order: savedOrder,
                });
            })
            .catch((error) => callback(error.code ? error : createServiceError('SAVE_UPDATE', error)));
    }

    function moveBrakiOrderDepartment({ department = 'progi', orderId, toDepartment, modifiedBy }, callback) {
        const sourceDepartment = normalizeDepartment(department);
        const targetDepartment = normalizeDepartment(toDepartment);

        if (!orderId || !targetDepartment) {
            callback(createServiceError('INVALID_INPUT'));
            return;
        }
        if (sourceDepartment === targetDepartment) {
            callback(createServiceError('SAME_DEPARTMENT'));
            return;
        }

        getBrakiOrderByShortageId(String(orderId))
            .then((shortage) => {
                if (!shortage || shortage.department?.slug !== sourceDepartment) {
                    throw createServiceError('NOT_FOUND');
                }

                const movedOrder = {
                    ...toLegacyBrakiOrder(shortage),
                    department: targetDepartment,
                    lastModified: Date.now(),
                };

                return relationalBrakiShortagesService
                    .upsertShortageFromOrder({
                        departmentSlug: targetDepartment,
                        order: movedOrder,
                        source: 'manual-braki',
                        isArchived: false,
                    })
                    .then(() => getBrakiOrderByShortageId(String(orderId)));
            })
            .then((savedShortage) => {
                const savedOrder = toLegacyBrakiOrder(savedShortage);
                const serverTimestamp = savedOrder.lastModified || Date.now();

                [sourceDepartment, targetDepartment].forEach((changedDepartment) => {
                    const tab = `braki_orders_${changedDepartment}`;
                    broadcastBrakiChange(changedDepartment, tab, {
                        type: 'order_department_changed',
                        page: getOrdersViewPage(changedDepartment),
                        tab,
                        orderId,
                        fromDepartment: sourceDepartment,
                        toDepartment: targetDepartment,
                        modifiedBy,
                        serverTimestamp,
                    });
                });

                callback(null, { success: true, order: savedOrder });
            })
            .catch((error) => callback(error.code ? error : createServiceError('SAVE_UPDATE', error)));
    }

    function getApiKeys() {
        return {
            brakiApiKey,
            _persistence: {
                ok: !brakiApiKeysLastWriteError,
                lastError: brakiApiKeysLastWriteError,
            },
        };
    }

    function regenerateApiKey() {
        brakiApiKey = generateApiKey();
        saveApiKeys();
        return { success: true, brakiApiKey };
    }

    function getApiLogs() {
        const logs = brakiApiLogs.slice(0, 50);
        if (!brakiApiLogsLastWriteError) return logs;

        return [
            {
                timestamp: new Date().toISOString(),
                method: 'SYSTEM',
                endpoint: 'braki-api-logs persistence',
                status: 'error',
                error: brakiApiLogsLastWriteError,
            },
            ...logs,
        ];
    }

    function initialize() {
        return Promise.all([loadApiKeys(), loadApiLogs()]);
    }

    return {
        addShortage,
        addShortages,
        authenticateApiKey,
        authenticateApiKeyValue,
        addBrakiOrder,
        getBrakiOrders,
        getApiKeys,
        getApiLogs,
        initialize,
        isDepartmentSupported: (department) => DEPARTMENTS.includes(department),
        logFailedRequest: (context) => logRequest(context, 'error'),
        logRequest: (context, status) => logRequest(context, status),
        moveBrakiOrderDepartment,
        patchBrakiOrder,
        regenerateApiKey,
    };
}

module.exports = createBrakiApiService;
