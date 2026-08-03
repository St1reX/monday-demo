const fs = require('fs');
const path = require('path');
const {
    DEPARTMENT_ORDER_STATUS,
    PALLET_STATUS,
    WAREHOUSE_ORDER_ITEM_STATUS,
    WAREHOUSE_ORDER_STATUS,
    WAREHOUSE_PACKAGE_STATUS,
    WAREHOUSE_ORDER_TYPE,
} = require('../../../shared/constants/statuses.constants');
const {
    STATUS_SCOPE,
    createWorkflowStatusesService,
    getStatusCode,
    getStatusLabel,
} = require('../../statuses/workflow-statuses.service');

function serviceError(status, message, details) {
    const error = new Error(message);
    error.status = status;
    if (details !== undefined) error.details = details;
    return error;
}

function toArray(value) {
    return Array.isArray(value) ? value : [];
}

function normalizeStatus(value) {
    const normalized = String(value || '').trim().toUpperCase();
    if (['COLLECTED', 'ZEBRANE', 'ZEBRANY'].includes(normalized)) return WAREHOUSE_ORDER_ITEM_STATUS.COLLECTED;
    if (['NOT_COLLECTED', 'NIEZEBRANE', 'NIE_ZEBRANE', 'NIEZEBRANY'].includes(normalized)) {
        return WAREHOUSE_ORDER_ITEM_STATUS.NOT_COLLECTED;
    }
    return null;
}

function normalizePalletName(value) {
    const normalized = String(value || '').trim();
    return normalized.length ? normalized : null;
}

function normalizePackageName(value) {
    const normalized = String(value || '').trim().replace(/\s+/g, ' ');
    return normalized.length ? normalized : null;
}

function normalizeOrderType(value) {
    return String(value || '').trim().toUpperCase() === WAREHOUSE_ORDER_TYPE.SMALL
        ? WAREHOUSE_ORDER_TYPE.SMALL
        : WAREHOUSE_ORDER_TYPE.BULK;
}

function isSmallWarehouseOrder(order) {
    return normalizeOrderType(order?.orderType) === WAREHOUSE_ORDER_TYPE.SMALL;
}

function palletNameLookupKey(value) {
    return String(value || '').trim().toUpperCase();
}

function parseOptionalInteger(value) {
    if (value === undefined || value === null || value === '') return null;
    const parsed = Number.parseInt(value, 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function parseQuantity(value) {
    if (value === undefined || value === null || value === '') return null;
    const parsed = Number.parseInt(String(value).replace(',', '.'), 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : NaN;
}

function parseOptionalNumber(value) {
    if (value === undefined || value === null || value === '') return null;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : NaN;
}

function requireUserId(value) {
    const userId = parseOptionalInteger(value);
    if (!userId) throw serviceError(401, 'Zalogowany użytkownik jest wymagany do pakowania zamówienia');
    return userId;
}

function parseBooleanFlag(value) {
    if (value === true || value === 1) return true;
    if (typeof value === 'string') {
        return ['1', 'true', 'tak', 'yes'].includes(value.trim().toLowerCase());
    }
    return false;
}

function hasNoPalletsFlag(options = {}) {
    return [
        options.noPallets,
        options.no_pallets,
        options.withoutPallets,
        options.without_pallets,
    ].some((value) => value !== undefined && value !== null && value !== '');
}

function parseClientTimestamp(value) {
    if (value === undefined || value === null || value === '') return null;
    if (value instanceof Date) {
        const timestamp = value.getTime();
        return Number.isFinite(timestamp) ? timestamp : null;
    }

    const numericValue = Number(value);
    if (Number.isFinite(numericValue)) return numericValue;

    const timestamp = new Date(value).getTime();
    return Number.isFinite(timestamp) ? timestamp : null;
}

function normalizeCompanyName(value) {
    return String(value || '').trim().toLowerCase();
}

function getContractorUploadsDir(baseDir) {
    return path.join(baseDir, 'data', 'uploads', 'order-contractors');
}

function getWarehouseGlsLabelsDir(baseDir) {
    return path.join(baseDir, 'data', 'uploads', 'warehouse-gls-labels');
}

function findCompanyLogoFile(companyName, baseDir) {
    const normalizedCompany = normalizeCompanyName(companyName);
    if (!normalizedCompany) return null;

    const directory = getContractorUploadsDir(baseDir);
    if (!fs.existsSync(directory)) return null;

    const targetFile = fs.readdirSync(directory).find((file) => {
        const nameWithoutExtension = path.basename(file, path.extname(file));
        return normalizeCompanyName(nameWithoutExtension) === normalizedCompany;
    });
    return targetFile || null;
}

function companyLogoFileExists(filename, baseDir) {
    if (!filename) return false;
    return fs.existsSync(path.join(getContractorUploadsDir(baseDir), path.basename(filename)));
}

function buildCompanyLogoUrl(filename) {
    return filename ? `/assets/order-contractors/${encodeURIComponent(path.basename(filename))}` : null;
}

function safeStorageName(value) {
    return String(value || '')
        .trim()
        .replace(/[^a-zA-Z0-9._-]+/g, '-')
        .replace(/^-+|-+$/g, '')
        || 'entry';
}

function persistGlsPackageArtifacts(baseDir, { order, pkg, trigger, request = null, response = null }) {
    const storageRoot = getWarehouseGlsLabelsDir(baseDir);
    const orderDir = path.join(
        storageRoot,
        safeStorageName(order.orderNumber || order.id),
        safeStorageName(pkg.name || pkg.id),
    );
    fs.mkdirSync(orderDir, { recursive: true });

    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const metadataFilename = `${timestamp}-${safeStorageName(trigger)}.json`;
    const metadataPath = path.join(orderDir, metadataFilename);
    const labelValue = response?.labelBase64 || response?.label || response?.labelContent || null;
    const labelExtension = safeStorageName(response?.labelExtension || response?.labelFormat || 'txt').toLowerCase();
    let labelPath = null;

    if (labelValue) {
        const labelFilename = `${timestamp}-${safeStorageName(trigger)}.${labelExtension}`;
        const fullLabelPath = path.join(orderDir, labelFilename);
        const encoding = response?.labelBase64 ? 'base64' : 'utf8';
        fs.writeFileSync(fullLabelPath, labelValue, encoding);
        labelPath = path.relative(baseDir, fullLabelPath).replace(/\\/g, '/');
    }

    const metadata = {
        provider: 'GLS',
        mode: 'prepared_for_gls_api',
        trigger,
        warehouseOrderId: order.id,
        warehouseOrderNumber: order.orderNumber,
        packageId: pkg.id,
        packageName: pkg.name,
        request,
        response,
        labelPath,
        createdAt: new Date().toISOString(),
    };
    fs.writeFileSync(metadataPath, JSON.stringify(metadata, null, 2), 'utf8');

    return {
        ...metadata,
        metadataPath: path.relative(baseDir, metadataPath).replace(/\\/g, '/'),
    };
}

function packageProductsWeight(items) {
    return toArray(items).reduce((sum, item) => {
        const quantity = Number(item.quantity || 0);
        const weight = Number(item.product?.weightKg || item.weightKg || 0);
        const total = quantity * weight;
        return sum + (Number.isFinite(total) ? total : 0);
    }, 0);
}

function deleteStoredGlsLabel(baseDir, labelPath) {
    const normalizedLabelPath = normalizeText(labelPath);
    if (!normalizedLabelPath) return;
    const fullPath = path.resolve(baseDir, normalizedLabelPath);
    const labelsRoot = path.resolve(getWarehouseGlsLabelsDir(baseDir));
    if (!fullPath.startsWith(labelsRoot + path.sep)) return;
    try {
        if (fs.existsSync(fullPath)) fs.unlinkSync(fullPath);
    } catch (error) {
        console.warn(`Failed to delete old GLS label ${normalizedLabelPath}:`, error.message);
    }
}

function resolveCompanyLogoUrl(companyName, baseDir, contractorLogoMap = new Map()) {
    const normalizedCompany = normalizeCompanyName(companyName);
    if (!normalizedCompany) return null;

    const contractorPhoto = contractorLogoMap.get(normalizedCompany);
    if (companyLogoFileExists(contractorPhoto, baseDir)) return buildCompanyLogoUrl(contractorPhoto);

    return buildCompanyLogoUrl(findCompanyLogoFile(companyName, baseDir));
}

function productImages(product, baseDir) {
    const sku = product?.skuCode || '';
    const department = product?.department?.slug || '';
    const images = [];
    const sourceDetails = product?.sourceDetails && typeof product.sourceDetails === 'object'
        ? product.sourceDetails
        : {};

    if (typeof product?.imagePath === 'string' && product.imagePath.trim()) {
        images.push(product.imagePath.trim());
    }

    toArray(sourceDetails.productPhotos).forEach((imagePath) => {
        if (typeof imagePath === 'string' && imagePath.trim()) images.push(imagePath.trim());
    });

    if (department === 'progi' && sku) {
        const productPhotoDir = path.join(baseDir, 'data', 'uploads', 'products', 'progi', 'product-photos');
        ['.png', '.jpg', '.jpeg', '.webp'].forEach((extension) => {
            const filename = `${sku}${extension}`;
            if (fs.existsSync(path.join(productPhotoDir, filename))) {
                images.push(`/dzialy/progi/bolmazdj/${encodeURIComponent(filename)}`);
            }
        });
    }

    return [...new Set(images)];
}

function serializeItem(item, baseDir) {
    const product = item.product || {};
    return {
        id: item.id,
        warehouseOrderId: item.warehouseOrderId,
        productId: item.productId,
        sku: product.skuCode || null,
        name: product.model || null,
        productName: product.model || null,
        model: product.model || null,
        dimension: product.dimension || null,
        position: product.warehousePosition || null,
        warehousePosition: product.warehousePosition || null,
        department: product.department?.slug || null,
        departmentName: product.department?.name || null,
        quantity: item.quantity,
        status: getStatusCode(item),
        statusLabel: getStatusLabel(item),
        palletId: item.palletId || null,
        palletName: item.pallet?.name || null,
        packageId: item.packageId || null,
        packageName: item.package?.name || null,
        sortOrder: item.sortOrder,
        updatedAt: item.updatedAt,
        images: productImages(product, baseDir),
        manufacturing: product.manufacturing || null,
    };
}

function palletBaseWeight(type) {
    return type === 'Skrzynia' ? 65 : 25;
}

function serializePallet(pallet) {
    const items = toArray(pallet.warehouseItems);
    const productsWeightKg = items.reduce((sum, item) => {
        const quantity = Number(item.quantity || 0);
        const weight = Number(item.product?.weightKg || 0);
        return sum + (Number.isFinite(quantity * weight) ? quantity * weight : 0);
    }, 0);
    const baseWeightKg = palletBaseWeight(pallet.type);
    const extraWeight = Number(pallet.extraWeight || 0);
    const manualWeightKg = pallet.manualWeightKg === null || pallet.manualWeightKg === undefined
        ? null
        : Number(pallet.manualWeightKg);
    const isManualWeight = Number.isFinite(manualWeightKg);
    const totalWeightKg = isManualWeight
        ? manualWeightKg
        : baseWeightKg + productsWeightKg + extraWeight;

    return {
        id: pallet.id,
        name: pallet.name,
        type: pallet.type || '',
        status: getStatusCode(pallet) || PALLET_STATUS.IN_PROGRESS,
        statusLabel: getStatusLabel(pallet) || '',
        statusColor: pallet.workflowStatus?.color || '',
        locked: (getStatusCode(pallet) || PALLET_STATUS.IN_PROGRESS) !== PALLET_STATUS.IN_PROGRESS,
        ready: Boolean(pallet.ready),
        readyForTransportAt: pallet.readyForTransportAt || null,
        pickedUpAt: pallet.pickedUpAt || null,
        deliveredAt: pallet.deliveredAt || null,
        pickedUpBy: pallet.pickedUpBy?.username || null,
        deliveredBy: pallet.deliveredBy?.username || null,
        manualWeightKg,
        ownerDepartmentId: pallet.ownerDepartmentId || null,
        warehouseOrderId: pallet.warehouseOrderId || null,
        itemCount: items.length,
        items: items.map((item) => item.id),
        summary: {
            itemCount: items.length,
            baseWeightKg,
            productsWeightKg,
            extraWeightKg: extraWeight,
            manualWeightKg,
            totalWeightKg,
            isManualWeight,
        },
    };
}

function serializePackage(pkg) {
    const items = toArray(pkg.items);
    const manualWeightKg = pkg.weightKg ?? null;
    const productsWeightKg = packageProductsWeight(pkg.items);
    const totalWeightKg = manualWeightKg ?? productsWeightKg;
    return {
        id: pkg.id,
        name: pkg.name,
        weightKg: totalWeightKg,
        manualWeightKg,
        glsParcelId: pkg.glsParcelId || null,
        glsParcelNumber: pkg.glsParcelNumber || null,
        glsLabelPath: pkg.glsLabelPath || null,
        glsLabelCreatedAt: pkg.glsLabelCreatedAt || null,
        glsMetadata: pkg.glsMetadata || null,
        status: getStatusCode(pkg) || WAREHOUSE_PACKAGE_STATUS.NOT_READY,
        statusLabel: getStatusLabel(pkg) || 'Niegotowa',
        statusColor: pkg.workflowStatus?.color || '',
        ready: getStatusCode(pkg) === WAREHOUSE_PACKAGE_STATUS.READY,
        printJobId: pkg.printJobId || null,
        printedAt: pkg.printedAt || null,
        itemCount: items.length,
        items: items.map((item) => item.id),
        summary: {
            itemCount: items.length,
            quantity: items.reduce((sum, item) => sum + (item.quantity || 0), 0),
            productsWeightKg,
            manualWeightKg,
            totalWeightKg,
            isManualWeight: manualWeightKg !== null,
        },
    };
}

function serializeDepartmentReadiness(order) {
    return toArray(order.departmentOrders).map((departmentOrder) => {
        const items = toArray(departmentOrder.items);
        return {
            id: departmentOrder.id,
            orderNumber: departmentOrder.legacyId,
            department: departmentOrder.department?.slug || null,
            departmentName: departmentOrder.department?.name || departmentOrder.department?.slug || null,
            status: getStatusCode(departmentOrder),
            statusLabel: getStatusLabel(departmentOrder),
            isReadyForWarehouse: getStatusCode(departmentOrder) === DEPARTMENT_ORDER_STATUS.SENT_TO_WAREHOUSE,
            itemCount: items.length,
        };
    });
}

function serializePackingSession(session) {
    return {
        id: session.id,
        userId: session.userId,
        username: session.user?.username || null,
        startedAt: session.startedAt,
        endedAt: session.endedAt,
        finished: Boolean(session.endedAt),
    };
}

function serializeOrder(order, baseDir, { includeItems = false, includeDepartmentReadiness = false, contractorLogoMap } = {}) {
    const items = toArray(order.items);
    const pallets = toArray(order.pallets);
    const packages = toArray(order.packages);
    return {
        id: order.id,
        orderNumber: order.orderNumber,
        company: order.company,
        orderType: normalizeOrderType(order.orderType),
        isSmallOrder: isSmallWarehouseOrder(order),
        companyLogoUrl: resolveCompanyLogoUrl(order.company, baseDir, contractorLogoMap),
        status: getStatusCode(order),
        statusLabel: getStatusLabel(order),
        distributedAt: order.distributedAt,
        packingStartedAt: order.packingStartedAt,
        readyAt: order.readyAt,
        archivedAt: order.archivedAt,
        dateTo: order.dateTo,
        noPallets: Boolean(order.noPallets),
        invertedPacking: Boolean(order.invertedPacking),
        createdBy: order.createdBy,
        createdAt: order.createdAt,
        updatedAt: order.updatedAt,
        packingSessions: toArray(order.packingSessions).map(serializePackingSession),
        counts: {
            itemCount: new Set(items.map((item) => item.productId || item.id)).size,
            collectedCount: items.filter((item) => getStatusCode(item) === WAREHOUSE_ORDER_ITEM_STATUS.COLLECTED).length,
            notCollectedCount: items.filter(
                (item) => getStatusCode(item) === WAREHOUSE_ORDER_ITEM_STATUS.NOT_COLLECTED,
            ).length,
            totalQuantity: items.reduce((sum, item) => sum + (item.quantity || 0), 0),
        },
        ...(includeItems ? { items: items.map((item) => serializeItem(item, baseDir)) } : {}),
        ...(includeItems ? { pallets: pallets.map(serializePallet) } : {}),
        ...(includeItems ? { packages: packages.map(serializePackage) } : {}),
        ...(includeDepartmentReadiness ? { departmentReadiness: serializeDepartmentReadiness(order) } : {}),
    };
}

function createWarehouseExternalApiService({
    baseDir,
    db,
    distributionService,
    ordersBroadcast,
    warehouseBroadcast,
}) {
    const workflowStatusesService = createWorkflowStatusesService({ db });

    async function resolvePalletStatusId(tx, status) {
        return workflowStatusesService.resolveStatusId(
            tx,
            STATUS_SCOPE.PALLET,
            status,
            { defaultCode: PALLET_STATUS.IN_PROGRESS },
        );
    }

    async function resolvePackageStatusId(tx, status) {
        return workflowStatusesService.resolveStatusId(
            tx,
            STATUS_SCOPE.WAREHOUSE_PACKAGE,
            status,
            { defaultCode: WAREHOUSE_PACKAGE_STATUS.NOT_READY },
        );
    }

    async function getContractorLogoMap(companyNames) {
        const normalizedNames = [...new Set(toArray(companyNames).map(normalizeCompanyName).filter(Boolean))];
        if (!normalizedNames.length) return new Map();

        const contractorNames = new Set(normalizedNames);
        const contractors = await db.prisma.orderContractor.findMany({
            where: { active: true },
            select: { name: true, photo: true },
        });

        return new Map(
            contractors
                .filter((contractor) => contractorNames.has(normalizeCompanyName(contractor.name)))
                .map((contractor) => [
                    normalizeCompanyName(contractor.name),
                    contractor.photo || null,
                ]),
        );
    }

    function broadcastWarehouseOrderStatusChange(order, previousStatus, sourceClientId = null) {
        if (!ordersBroadcast) return;
        const nextStatus = getStatusCode(order);
        if (!previousStatus || previousStatus === nextStatus) return;
        if (
            [WAREHOUSE_ORDER_STATUS.WAITING_FOR_TRANSPORT, WAREHOUSE_ORDER_STATUS.SHIPPED].includes(previousStatus)
            && nextStatus !== WAREHOUSE_ORDER_STATUS.SHIPPED
        ) {
            return;
        }

        const statusLabel = getStatusLabel(order) || nextStatus;
        const payload = {
            type: 'warehouse_order_status_changed',
            department: 'magazyn',
            warehouseOrderId: order.id,
            previousStatus,
            status: nextStatus,
            statusLabel,
            order: {
                id: order.id,
                name: order.orderNumber,
                orderNumber: order.orderNumber,
                company: order.company,
            },
            title: 'Status zamówienia magazynowego zmieniony',
            message: `Zamówienie ${order.orderNumber || order.id} ma status: ${statusLabel}`,
            ...(sourceClientId ? { sourceClientId } : {}),
        };
        const options = sourceClientId ? { excludeClientId: sourceClientId } : {};

        ordersBroadcast.broadcastViewUpdate('warehouse-menu', 'all', payload, options);
        ordersBroadcast.broadcastViewUpdate('warehouse-order-detail', String(order.id), payload, options);
    }

    function broadcastPalletChange(orderId, payload, sourceClientId = null) {
        if (!ordersBroadcast) return;
        const sourcedPayload = sourceClientId ? { ...payload, sourceClientId } : payload;
        const options = sourceClientId ? { excludeClientId: sourceClientId } : {};
        ordersBroadcast.broadcastViewUpdate('warehouse-menu', 'all', sourcedPayload, options);
        ordersBroadcast.broadcastViewUpdate('warehouse-order-detail', String(orderId), sourcedPayload, options);
        ordersBroadcast.broadcastViewUpdate('warehouse-pallets', String(orderId), sourcedPayload, options);
        ordersBroadcast.broadcastViewUpdate('warehouse-packages', String(orderId), sourcedPayload, options);
    }

    function orderInclude(includeProductDetails = false, includeDepartmentDetails = false) {
        const itemInclude = {
            workflowStatus: true,
        };
        if (includeProductDetails) {
            itemInclude.product = {
                include: {
                    department: { select: { slug: true, name: true } },
                },
            };
            itemInclude.pallet = { select: { id: true, name: true } };
            itemInclude.package = { select: { id: true, name: true } };
        }

        return {
            workflowStatus: true,
            ...(includeDepartmentDetails ? {
                departmentOrders: {
                    where: { isArchived: false },
                    include: {
                        department: { select: { slug: true, name: true } },
                        workflowStatus: true,
                        items: { include: { workflowStatus: true } },
                    },
                    orderBy: [{ id: 'asc' }],
                },
            } : {}),
            items: {
                include: itemInclude,
                orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
            },
            pallets: {
                include: {
                    workflowStatus: true,
                    pickedUpBy: { select: { id: true, username: true } },
                    deliveredBy: { select: { id: true, username: true } },
                    warehouseItems: {
                        select: {
                            id: true,
                            quantity: true,
                            product: { select: { weightKg: true } },
                        },
                    },
                },
                orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
            },
            packages: {
                include: {
                    items: { select: { id: true, quantity: true } },
                },
                orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
            },
            packingSessions: {
                include: { user: { select: { id: true, username: true } } },
                orderBy: [{ startedAt: 'asc' }, { id: 'asc' }],
            },
        };
    }

    function packageInclude() {
        return {
            workflowStatus: true,
            items: {
                include: {
                    workflowStatus: true,
                    product: {
                        include: {
                            department: { select: { slug: true, name: true } },
                        },
                    },
                    pallet: { select: { id: true, name: true } },
                    package: { select: { id: true, name: true } },
                },
                orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
            },
        };
    }

    async function loadOrder(tx, orderId, includeProductDetails = true, includeDepartmentDetails = false) {
        const parsedOrderId = Number.parseInt(orderId, 10);
        if (!Number.isFinite(parsedOrderId)) throw serviceError(400, 'Invalid warehouse order id');

        const order = await tx.warehouseOrder.findUnique({
            where: { id: parsedOrderId },
            include: orderInclude(includeProductDetails, includeDepartmentDetails),
        });
        if (!order) throw serviceError(404, 'Warehouse order not found');
        return order;
    }

    async function loadSmallOrder(tx, orderId) {
        const order = await loadOrder(tx, orderId, false);
        if (!isSmallWarehouseOrder(order)) {
            throw serviceError(409, 'Package API is available only for small warehouse orders');
        }
        return order;
    }

    function assertOrderClaimable(order) {
        if (getStatusCode(order) === WAREHOUSE_ORDER_STATUS.NEW) {
            throw serviceError(409, 'New warehouse order cannot be claimed');
        }
    }

    async function listReadyOrders() {
        const orders = await db.prisma.warehouseOrder.findMany({
            where: {
                workflowStatus: { code: { not: WAREHOUSE_ORDER_STATUS.NEW } },
                archivedAt: null,
            },
            include: orderInclude(false),
            orderBy: [{ createdAt: 'asc' }],
        });
        const contractorLogoMap = await getContractorLogoMap(orders.map((order) => order.company));

        return orders.map((order) => serializeOrder(order, baseDir, { contractorLogoMap }));
    }

    async function nextPackageName(tx, warehouseOrderId) {
        const packages = await tx.warehouseOrderPackage.findMany({
            where: { warehouseOrderId },
            select: { name: true },
        });
        const usedNumbers = new Set(
            packages
                .map((pkg) => Number.parseInt(String(pkg.name || '').replace(/^P/i, ''), 10))
                .filter(Number.isFinite),
        );
        let sequence = 1;
        while (usedNumbers.has(sequence)) sequence += 1;
        return `P${String(sequence).padStart(2, '0')}`;
    }

    async function createPackage(orderId, data = {}, options = {}) {
        const parsedOrderId = Number.parseInt(orderId, 10);
        if (!Number.isFinite(parsedOrderId)) throw serviceError(400, 'Invalid warehouse order id');
        const weightKg = parseOptionalNumber(data.weightKg ?? data.weight);
        if (Number.isNaN(weightKg) || weightKg < 0) throw serviceError(400, 'Invalid package weight');

        const result = await db.prisma.$transaction(async (tx) => {
            const order = await loadSmallOrder(tx, parsedOrderId);
            const name = normalizePackageName(data.name) || await nextPackageName(tx, order.id);
            const lastPackage = await tx.warehouseOrderPackage.findFirst({
                where: { warehouseOrderId: order.id },
                orderBy: [{ sortOrder: 'desc' }, { id: 'desc' }],
                select: { sortOrder: true },
            });
            const pkg = await tx.warehouseOrderPackage.create({
                data: {
                    warehouseOrderId: order.id,
                    statusId: await resolvePackageStatusId(tx, WAREHOUSE_PACKAGE_STATUS.NOT_READY),
                    name,
                    weightKg,
                    sortOrder: (lastPackage?.sortOrder ?? -1) + 1,
                },
                include: packageInclude(),
            });
            return { order, package: pkg };
        });

        broadcastPalletChange(result.order.id, {
            type: 'warehouse_package_created',
            warehouseOrderId: result.order.id,
            packageId: result.package.id,
            packageName: result.package.name,
        }, resolveSourceClientId(options));

        return serializePackage(result.package);
    }

    async function finishPackage(orderId, packageId, data = {}, options = {}) {
        const parsedOrderId = Number.parseInt(orderId, 10);
        const parsedPackageId = Number.parseInt(packageId, 10);
        if (!Number.isFinite(parsedOrderId) || !Number.isFinite(parsedPackageId)) {
            throw serviceError(400, 'Invalid warehouse order or package id');
        }
        const weightKg = parseOptionalNumber(data.weightKg ?? data.weight);
        if (Number.isNaN(weightKg) || weightKg < 0) throw serviceError(400, 'Invalid package weight');

        const result = await db.prisma.$transaction(async (tx) => {
            const order = await loadSmallOrder(tx, parsedOrderId);
            const pkg = await tx.warehouseOrderPackage.findFirst({
                where: { id: parsedPackageId, warehouseOrderId: order.id },
                include: packageInclude(),
            });
            if (!pkg) throw serviceError(404, 'Package not found');
            if (!pkg.items.length) throw serviceError(409, 'Paczka nie ma przypisanych pozycji');

            const notCollectedItems = pkg.items.filter(
                (item) => getStatusCode(item) !== WAREHOUSE_ORDER_ITEM_STATUS.COLLECTED,
            );
            if (notCollectedItems.length) {
                throw serviceError(409, 'Package can be finalized only with collected items', {
                    itemIds: notCollectedItems.map((item) => item.id),
                });
            }

            const updatedPackage = await tx.warehouseOrderPackage.update({
                where: { id: pkg.id },
                data: {
                    statusId: await resolvePackageStatusId(tx, WAREHOUSE_PACKAGE_STATUS.READY),
                    ...(weightKg !== null ? { weightKg } : {}),
                },
                include: packageInclude(),
            });
            const updatedOrder = await loadOrder(tx, order.id, true);
            return { order: updatedOrder, package: updatedPackage };
        });

        const glsArtifacts = persistGlsPackageArtifacts(baseDir, {
            order: result.order,
            pkg: result.package,
            trigger: 'package_finish',
            request: data.glsRequest ?? data.request ?? null,
            response: data.glsResponse ?? data.response ?? null,
        });
        if (result.package.glsLabelPath && glsArtifacts.labelPath !== result.package.glsLabelPath) {
            deleteStoredGlsLabel(baseDir, result.package.glsLabelPath);
        }
        result.package = await db.prisma.warehouseOrderPackage.update({
            where: { id: result.package.id },
            data: {
                glsLabelPath: glsArtifacts.labelPath || null,
                glsLabelCreatedAt: new Date(),
                glsMetadata: glsArtifacts,
            },
            include: packageInclude(),
        });
        result.order = await loadOrder(db.prisma, result.order.id, true);

        broadcastPalletChange(result.order.id, {
            type: 'warehouse_package_finalized',
            warehouseOrderId: result.order.id,
            packageId: result.package.id,
            packageName: result.package.name,
            weightKg: result.package.weightKg,
        }, resolveSourceClientId(options));

        const contractorLogoMap = await getContractorLogoMap([result.order.company]);
        return {
            package: serializePackage(result.package),
            order: serializeOrder(result.order, baseDir, { includeItems: true, contractorLogoMap }),
        };
    }

    function shouldCreateVirtualPallet(options = {}) {
        return (
            parseBooleanFlag(options.noPallets)
            || parseBooleanFlag(options.no_pallets)
            || parseBooleanFlag(options.withoutPallets)
            || parseBooleanFlag(options.without_pallets)
        );
    }

    function shouldUseInvertedPacking(options = {}) {
        return (
            parseBooleanFlag(options.invertedPacking)
            || parseBooleanFlag(options.inverted_packing)
        );
    }

    async function ensureVirtualPallet(tx, warehouseOrderId) {
        const existing = await tx.pallet.findFirst({
            where: {
                warehouseOrderId,
                ownerDepartmentId: null,
            },
            orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
            select: { id: true },
        });
        if (existing) return existing;

        const statusId = await resolvePalletStatusId(tx, PALLET_STATUS.IN_PROGRESS);
        return tx.pallet.create({
            data: {
                warehouseOrderId,
                ownerDepartmentId: null,
                statusId,
                name: 'M01',
                type: 'EuPaleta',
                sortOrder: 0,
            },
            select: { id: true },
        });
    }

    async function claimOrder(orderId, options = {}) {
        const userId = requireUserId(options.userId);
        const collectingStatusId = await workflowStatusesService.resolveStatusId(
            db.prisma,
            STATUS_SCOPE.WAREHOUSE_ORDER,
            WAREHOUSE_ORDER_STATUS.COLLECTING,
        );
        const requestedInvertedPacking = shouldUseInvertedPacking(options);
        const collectedStatusId = requestedInvertedPacking
            ? await workflowStatusesService.resolveStatusId(
                db.prisma,
                STATUS_SCOPE.WAREHOUSE_ITEM,
                WAREHOUSE_ORDER_ITEM_STATUS.COLLECTED,
            )
            : null;

        const result = await db.prisma.$transaction(async (tx) => {
            const existingOrder = await loadOrder(tx, orderId, true);
            assertOrderClaimable(existingOrder);
            const smallOrder = isSmallWarehouseOrder(existingOrder);
            if (smallOrder && hasNoPalletsFlag(options)) {
                throw serviceError(400, 'noPallets is not accepted for small warehouse orders', {
                    orderType: WAREHOUSE_ORDER_TYPE.SMALL,
                });
            }
            const requestedNoPallets = smallOrder ? false : shouldCreateVirtualPallet(options);
            const now = new Date();

            const firstClaimUpdate = await tx.warehouseOrder.updateMany({
                where: {
                    id: existingOrder.id,
                    packingStartedAt: null,
                },
                data: {
                    statusId: collectingStatusId,
                    noPallets: requestedNoPallets,
                    invertedPacking: smallOrder ? false : requestedInvertedPacking,
                    packingStartedAt: now,
                },
            });
            const isFirstPackingClaim = firstClaimUpdate.count > 0;

            if (!isFirstPackingClaim) {
                await tx.warehouseOrder.update({
                    where: { id: existingOrder.id },
                    data: { statusId: collectingStatusId },
                });
            }

            if (isFirstPackingClaim && requestedInvertedPacking && !smallOrder) {
                await tx.warehouseOrderItem.updateMany({
                    where: { warehouseOrderId: existingOrder.id },
                    data: { statusId: collectedStatusId },
                });
            }

            await tx.warehouseOrderPackingSession.upsert({
                where: {
                    warehouseOrderId_userId: {
                        warehouseOrderId: existingOrder.id,
                        userId,
                    },
                },
                create: {
                    warehouseOrderId: existingOrder.id,
                    userId,
                    startedAt: now,
                },
                update: {},
            });

            const claimedOrder = await tx.warehouseOrder.findUnique({
                where: { id: existingOrder.id },
                select: { noPallets: true },
            });

            if (claimedOrder?.noPallets && !smallOrder) {
                await ensureVirtualPallet(tx, existingOrder.id);
            }

            const orderWithPallets = await loadOrder(tx, existingOrder.id, true);

            return {
                order: orderWithPallets,
                previousStatus: getStatusCode(existingOrder),
            };
        });

        broadcastWarehouseOrderStatusChange(result.order, result.previousStatus);
        const contractorLogoMap = await getContractorLogoMap([result.order.company]);

        return serializeOrder(result.order, baseDir, { includeItems: true, contractorLogoMap });
    }

    async function getOrderDetails(orderId) {
        const order = await loadOrder(db.prisma, orderId, true, true);
        const contractorLogoMap = await getContractorLogoMap([order.company]);

        return serializeOrder(order, baseDir, {
            includeItems: true,
            includeDepartmentReadiness: true,
            contractorLogoMap,
        });
    }

    async function resolvePallet(tx, warehouseOrderId, item) {
        const palletId = parseOptionalInteger(item.palletId ?? item.pallet_id ?? item.pallet);
        const palletName = normalizePalletName(
            item.palletName
            ?? item.pallet_name
            ?? (palletId ? null : item.palletId)
            ?? (palletId ? null : item.pallet_id)
            ?? (palletId ? null : item.pallet),
        );
        if (!palletId && !palletName) return null;

        const pallet = await tx.pallet.findFirst({
            where: {
                warehouseOrderId,
                ownerDepartmentId: null,
                ...(palletId ? { id: palletId } : { name: palletName }),
            },
            select: { id: true },
        });
        if (!pallet) {
            throw serviceError(404, 'Pallet not found', {
                palletId: palletId || undefined,
                palletName: palletName || undefined,
            });
        }
        return pallet;
    }

    async function resolvePackage(tx, warehouseOrderId, item) {
        const packageId = parseOptionalInteger(item.packageId ?? item.package_id ?? item.package);
        const packageName = normalizePackageName(
            item.packageName
            ?? item.package_name
            ?? (packageId ? null : item.packageId)
            ?? (packageId ? null : item.package_id)
            ?? (packageId ? null : item.package),
        );
        if (!packageId && !packageName) return null;

        const pkg = await tx.warehouseOrderPackage.findFirst({
            where: {
                warehouseOrderId,
                ...(packageId ? { id: packageId } : { name: packageName }),
            },
            select: { id: true, name: true },
        });
        if (!pkg) {
            throw serviceError(404, 'Package not found', {
                packageId: packageId || undefined,
                packageName: packageName || undefined,
            });
        }
        return pkg;
    }

    function itemClientTimestamp(item) {
        return parseClientTimestamp(
            item.updatedAt
            ?? item.updated_at
            ?? item.timestamp
            ?? item.lastModified
            ?? item.last_modified
            ?? item.serverTimestamp
            ?? item.server_timestamp,
        );
    }

    function findItemConflicts(existingItems, itemsById) {
        return existingItems
            .map((existingItem) => {
                const inputItem = itemsById.get(existingItem.id);
                const clientTimestamp = itemClientTimestamp(inputItem || {});
                const serverTimestamp = existingItem.updatedAt?.getTime?.() || null;

                if (!Number.isFinite(clientTimestamp) || !serverTimestamp) return null;
                if (serverTimestamp <= clientTimestamp) return null;

                return {
                    itemId: existingItem.id,
                    warehouseOrderId: existingItem.warehouseOrderId,
                    clientTimestamp,
                    serverTimestamp,
                    item: serializeItem(existingItem, baseDir),
                };
            })
            .filter(Boolean);
    }

    function broadcastItemsStatusChange(order, updatedItems, serializedOrder, sourceClientId = null) {
        const payload = {
            type: 'warehouse_order_items_updated',
            warehouseOrderId: order.id,
            orderNumber: order.orderNumber,
            company: order.company,
            items: toArray(updatedItems).map((item) => serializeItem(item, baseDir)),
            order: serializedOrder,
            updatedAt: order.updatedAt,
            serverTimestamp: Date.now(),
            ...(sourceClientId ? { sourceClientId } : {}),
        };
        const options = sourceClientId ? { excludeClientId: sourceClientId } : {};

        warehouseBroadcast?.broadcastOrderItemsUpdate?.(order.id, payload, options);
        ordersBroadcast?.broadcastViewUpdate?.('warehouse-order-detail', String(order.id), payload, options);
        ordersBroadcast?.broadcastViewUpdate?.('warehouse-menu', 'all', payload, options);
    }

    function resolveSourceClientId(options = {}) {
        return options.sourceClientId || options.source_client_id || options.clientId || options.client_id || null;
    }

    function itemStatusChangeWhere(itemId, warehouseOrderId, data) {
        const changedFields = [{ statusId: { not: data.statusId } }];
        if (Object.prototype.hasOwnProperty.call(data, 'palletId')) {
            if (data.palletId === null) {
                changedFields.push({ palletId: { not: null } });
            } else {
                changedFields.push({ palletId: null }, { palletId: { not: data.palletId } });
            }
        }
        if (Object.prototype.hasOwnProperty.call(data, 'packageId')) {
            if (data.packageId === null) {
                changedFields.push({ packageId: { not: null } });
            } else {
                changedFields.push({ packageId: null }, { packageId: { not: data.packageId } });
            }
        }

        return {
            id: itemId,
            warehouseOrderId,
            OR: changedFields,
        };
    }

    async function updateItemsStatus(orderId, itemsInput, options = {}) {
        const parsedOrderId = Number.parseInt(orderId, 10);
        if (!Number.isFinite(parsedOrderId)) throw serviceError(400, 'Invalid warehouse order id');
        const items = toArray(itemsInput)
            .map((item) => ({
                id: Number.parseInt(item.id ?? item.itemId, 10),
                status: normalizeStatus(item.status),
                palletId: item.palletId ?? item.pallet_id ?? item.pallet,
                palletName: item.palletName ?? item.pallet_name,
                packageId: item.packageId ?? item.package_id ?? item.package,
                packageName: item.packageName ?? item.package_name,
                quantity: parseQuantity(item.quantity ?? item.qty ?? item.sztuki ?? item['Ilość'] ?? item.Ilosc),
                updatedAt: item.updatedAt ?? item.updated_at,
                timestamp: item.timestamp,
                lastModified: item.lastModified ?? item.last_modified,
                serverTimestamp: item.serverTimestamp ?? item.server_timestamp,
            }))
            .filter((item) => Number.isFinite(item.id));

        if (!items.length) throw serviceError(400, 'Missing items');

        const invalidItems = items.filter((item) => !item.status);
        if (invalidItems.length) throw serviceError(400, 'Invalid warehouse item status', { invalidItems });

        const statuses = new Map();
        for (const status of new Set(items.map((item) => item.status))) {
            statuses.set(
                status,
                await workflowStatusesService.resolveStatusId(db.prisma, STATUS_SCOPE.WAREHOUSE_ITEM, status),
            );
        }

        const result = await db.prisma.$transaction(async (tx) => {
            const existingOrder = await loadOrder(tx, parsedOrderId, false);
            assertOrderClaimable(existingOrder);
            const smallOrder = isSmallWarehouseOrder(existingOrder);

            const existingItems = await tx.warehouseOrderItem.findMany({
                where: { warehouseOrderId: parsedOrderId, id: { in: items.map((item) => item.id) } },
                include: {
                    workflowStatus: true,
                    product: {
                        include: {
                            department: { select: { slug: true, name: true } },
                        },
                    },
                    pallet: { select: { id: true, name: true } },
                    package: { select: { id: true, name: true } },
                },
            });
            const existingIds = new Set(existingItems.map((item) => item.id));
            const missingIds = items.map((item) => item.id).filter((id) => !existingIds.has(id));
            if (missingIds.length) throw serviceError(404, 'Warehouse order items not found', { missingIds });

            const itemsById = new Map(items.map((item) => [item.id, item]));
            const conflicts = findItemConflicts(existingItems, itemsById);
            if (conflicts.length) {
                throw serviceError(409, 'Warehouse order item conflict', {
                    error: 'conflict',
                    conflicts,
                });
            }

            const updatedItemIds = new Set();
            for (const item of items) {
                const data = { statusId: statuses.get(item.status) };
                const existingItem = existingItems.find((entry) => entry.id === item.id);
                if (!existingItem) continue;
                if (Number.isNaN(item.quantity)) {
                    throw serviceError(400, 'Invalid partial quantity', { itemId: item.id });
                }
                if (item.quantity !== null && item.quantity > existingItem.quantity) {
                    throw serviceError(400, 'Partial quantity cannot exceed item quantity', {
                        itemId: item.id,
                        quantity: item.quantity,
                        availableQuantity: existingItem.quantity,
                    });
                }
                if (item.status === WAREHOUSE_ORDER_ITEM_STATUS.COLLECTED) {
                    const pkg = smallOrder ? await resolvePackage(tx, parsedOrderId, item) : null;
                    const pallet = smallOrder ? null : await resolvePallet(tx, parsedOrderId, item);
                    if (pallet) data.palletId = pallet.id;
                    if (pkg) data.packageId = pkg.id;
                } else if (item.status === WAREHOUSE_ORDER_ITEM_STATUS.NOT_COLLECTED) {
                    data.palletId = null;
                    data.packageId = null;
                }
                const existingStatus = getStatusCode(existingItem);
                const targetPalletId = item.status === WAREHOUSE_ORDER_ITEM_STATUS.COLLECTED
                    ? data.palletId || existingItem.palletId || null
                    : null;
                const targetPackageId = item.status === WAREHOUSE_ORDER_ITEM_STATUS.COLLECTED
                    ? data.packageId || existingItem.packageId || null
                    : null;
                const mergeTarget = [
                    WAREHOUSE_ORDER_ITEM_STATUS.COLLECTED,
                    WAREHOUSE_ORDER_ITEM_STATUS.NOT_COLLECTED,
                ].includes(item.status)
                    ? await tx.warehouseOrderItem.findFirst({
                        where: {
                            warehouseOrderId: parsedOrderId,
                            productId: existingItem.productId,
                            statusId: data.statusId,
                            palletId: item.status === WAREHOUSE_ORDER_ITEM_STATUS.COLLECTED ? targetPalletId : null,
                            packageId: item.status === WAREHOUSE_ORDER_ITEM_STATUS.COLLECTED ? targetPackageId : null,
                            id: { not: existingItem.id },
                        },
                        orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
                    })
                    : null;

                if (
                    item.status === WAREHOUSE_ORDER_ITEM_STATUS.COLLECTED
                    && item.quantity !== null
                    && item.quantity < existingItem.quantity
                ) {
                    if (existingStatus !== WAREHOUSE_ORDER_ITEM_STATUS.NOT_COLLECTED) {
                        throw serviceError(409, 'Partial collection is available only for not collected items', {
                            itemId: item.id,
                        });
                    }

                    if (mergeTarget) {
                        await tx.warehouseOrderItem.update({
                            where: { id: mergeTarget.id },
                            data: { quantity: mergeTarget.quantity + item.quantity },
                        });
                        updatedItemIds.add(mergeTarget.id);
                    } else {
                        const createdItem = await tx.warehouseOrderItem.create({
                            data: {
                                warehouseOrderId: parsedOrderId,
                                productId: existingItem.productId,
                                palletId: targetPalletId,
                                packageId: targetPackageId,
                                statusId: data.statusId,
                                quantity: item.quantity,
                                sortOrder: existingItem.sortOrder,
                            },
                        });
                        updatedItemIds.add(createdItem.id);
                    }

                    const notCollectedStatusId = await workflowStatusesService.resolveStatusId(
                        tx,
                        STATUS_SCOPE.WAREHOUSE_ITEM,
                        WAREHOUSE_ORDER_ITEM_STATUS.NOT_COLLECTED,
                    );
                    await tx.warehouseOrderItem.update({
                        where: { id: existingItem.id },
                        data: {
                            quantity: existingItem.quantity - item.quantity,
                            statusId: notCollectedStatusId,
                            palletId: null,
                        },
                    });
                    updatedItemIds.add(existingItem.id);
                    continue;
                }

                if (
                    mergeTarget
                    && [WAREHOUSE_ORDER_ITEM_STATUS.COLLECTED, WAREHOUSE_ORDER_ITEM_STATUS.NOT_COLLECTED].includes(existingStatus)
                    && existingStatus !== item.status
                ) {
                    await tx.warehouseOrderItem.update({
                        where: { id: mergeTarget.id },
                        data: { quantity: mergeTarget.quantity + existingItem.quantity },
                    });
                    await tx.warehouseOrderItem.delete({ where: { id: existingItem.id } });
                    updatedItemIds.add(mergeTarget.id);
                    continue;
                }

                const updateResult = await tx.warehouseOrderItem.updateMany({
                    where: itemStatusChangeWhere(item.id, parsedOrderId, data),
                    data,
                });
                if (updateResult.count > 0) updatedItemIds.add(item.id);
            }

            const order = await loadOrder(tx, parsedOrderId, true);
            const updatedItems = order.items.filter((item) => updatedItemIds.has(item.id));
            return { order, updatedItems };
        });
        const contractorLogoMap = await getContractorLogoMap([result.order.company]);
        const serializedOrder = serializeOrder(result.order, baseDir, { includeItems: true, contractorLogoMap });

        if (result.updatedItems.length) {
            broadcastItemsStatusChange(
                result.order,
                result.updatedItems,
                serializedOrder,
                resolveSourceClientId(options),
            );
        }

        return serializedOrder;
    }

    function itemIdsToStatusPayload(itemIds, status, pallet = {}) {
        const sharedPallet = pallet.palletId ?? pallet.pallet_id ?? pallet.pallet;
        const sharedPalletId = parseOptionalInteger(sharedPallet);
        const sharedPalletName = pallet.palletName
            ?? pallet.pallet_name
            ?? (sharedPalletId ? undefined : pallet.pallet);
        const sharedPackage = pallet.packageId ?? pallet.package_id ?? pallet.package;
        const sharedPackageId = parseOptionalInteger(sharedPackage);
        const sharedPackageName = pallet.packageName
            ?? pallet.package_name
            ?? (sharedPackageId ? undefined : pallet.package);
        return toArray(itemIds).map((item) => ({
            id: item && typeof item === 'object' ? item.id ?? item.itemId : item,
            status,
            quantity: item && typeof item === 'object'
                ? item.quantity ?? item.qty ?? item.sztuki ?? item['Ilość'] ?? item.Ilosc
                : undefined,
            updatedAt: item && typeof item === 'object' ? item.updatedAt ?? item.updated_at : undefined,
            timestamp: item && typeof item === 'object' ? item.timestamp : undefined,
            lastModified: item && typeof item === 'object' ? item.lastModified ?? item.last_modified : undefined,
            serverTimestamp: item && typeof item === 'object'
                ? item.serverTimestamp ?? item.server_timestamp
                : undefined,
            palletId: item && typeof item === 'object'
                ? item.palletId ?? item.pallet_id ?? item.pallet ?? sharedPallet
                : sharedPallet,
            palletName: item && typeof item === 'object'
                ? item.palletName ?? item.pallet_name ?? sharedPalletName
                : sharedPalletName,
            packageId: item && typeof item === 'object'
                ? item.packageId ?? item.package_id ?? item.package ?? sharedPackage
                : sharedPackage,
            packageName: item && typeof item === 'object'
                ? item.packageName ?? item.package_name ?? sharedPackageName
                : sharedPackageName,
        }));
    }

    function packingPendingMessage(pendingSessions) {
        const names = pendingSessions.map((session) => session.user?.username || `użytkownik ${session.userId}`);
        return `Twoje zakończenie zbierania zostało zapisane. Czekamy jeszcze na: ${names.join(', ')}. Zamówienie zostanie przekazane dalej, gdy wszyscy pakujący zakończą zbieranie.`;
    }

    async function finishCollecting(orderId, options = {}) {
        const userId = requireUserId(options.userId);
        const parsedOrderId = Number.parseInt(orderId, 10);
        if (!Number.isFinite(parsedOrderId)) throw serviceError(400, 'Invalid warehouse order id');

        const finishState = await db.prisma.$transaction(async (tx) => {
            const order = await loadOrder(tx, parsedOrderId, false);
            const session = toArray(order.packingSessions).find((entry) => Number(entry.userId) === userId);
            if (!session) {
                throw serviceError(409, 'Najpierw rozpocznij zbieranie zamówienia przez claim');
            }

            if (!session.endedAt) {
                await tx.warehouseOrderPackingSession.update({
                    where: { id: session.id },
                    data: { endedAt: new Date() },
                });
            }

            const updatedOrder = await loadOrder(tx, parsedOrderId, true);
            const pendingSessions = toArray(updatedOrder.packingSessions)
                .filter((entry) => !entry.endedAt);
            return { order: updatedOrder, pendingSessions };
        });

        if (finishState.pendingSessions.length) {
            const contractorLogoMap = await getContractorLogoMap([finishState.order.company]);
            return {
                warehouseOrderId: finishState.order.id,
                status: getStatusCode(finishState.order),
                finished: false,
                waitingForPackers: true,
                pendingPackers: finishState.pendingSessions.map(serializePackingSession),
                message: packingPendingMessage(finishState.pendingSessions),
                order: serializeOrder(finishState.order, baseDir, { includeItems: true, contractorLogoMap }),
            };
        }

        const order = finishState.order;
        const hasNotCollectedItems = toArray(order.items).some(
            (item) => getStatusCode(item) === WAREHOUSE_ORDER_ITEM_STATUS.NOT_COLLECTED,
        );

        if (hasNotCollectedItems) {
            if (!distributionService) throw serviceError(500, 'Distribution service is not configured');
            const distributionResult = await distributionService.distribute(parsedOrderId);
            return {
                ...distributionResult,
                finished: true,
                waitingForPackers: false,
                message: isSmallWarehouseOrder(order)
                    ? 'Wszyscy pakujący zakończyli zbieranie. Braki z małego zamówienia zostały przekazane do zakładki braki.'
                    : 'Wszyscy pakujący zakończyli zbieranie. Zamówienie zostało przekazane do działów.',
            };
        }

        const waitingStatusId = await workflowStatusesService.resolveStatusId(
            db.prisma,
            STATUS_SCOPE.WAREHOUSE_ORDER,
            WAREHOUSE_ORDER_STATUS.WAITING_FOR_TRANSPORT,
        );
        const updatedOrder = await db.prisma.warehouseOrder.update({
            where: { id: parsedOrderId },
            data: {
                statusId: waitingStatusId,
                readyAt: order.readyAt || new Date(),
            },
            include: orderInclude(true),
        });

        broadcastWarehouseOrderStatusChange(updatedOrder, getStatusCode(order));
        const contractorLogoMap = await getContractorLogoMap([updatedOrder.company]);

        return {
            warehouseOrderId: updatedOrder.id,
            status: getStatusCode(updatedOrder),
            readyAt: updatedOrder.readyAt,
            created: false,
            finished: true,
            waitingForPackers: false,
            message: 'Wszyscy pakujący zakończyli zbieranie. Zamówienie oczekuje na transport.',
            departmentOrders: [],
            order: serializeOrder(updatedOrder, baseDir, { includeItems: true, contractorLogoMap }),
        };
    }

    function normalizeWarehousePalletWeights(palletsInput) {
        const pallets = toArray(palletsInput).map((entry) => {
            const palletId = parseOptionalInteger(entry?.palletId ?? entry?.pallet_id ?? entry?.id);
            const name = normalizePalletName(entry?.palletName ?? entry?.pallet_name ?? entry?.name);
            const manualWeightKg = parseOptionalNumber(
                entry?.manualWeightKg ?? entry?.manualWeight ?? entry?.weightKg ?? entry?.weight,
            );

            return { palletId, name, manualWeightKg };
        });
        if (!pallets.length) throw serviceError(400, 'Missing pallets');

        const invalidPallets = pallets.filter(
            (pallet) => (!pallet.palletId && !pallet.name)
                || pallet.manualWeightKg === null
                || !Number.isFinite(pallet.manualWeightKg)
                || pallet.manualWeightKg < 0,
        );
        if (invalidPallets.length) throw serviceError(400, 'Invalid pallet data', { invalidPallets });

        return pallets;
    }

    async function saveWarehousePalletWeights(orderId, palletsInput, options = {}) {
        const parsedOrderId = Number.parseInt(orderId, 10);
        if (!Number.isFinite(parsedOrderId)) throw serviceError(400, 'Invalid warehouse order id');
        const pallets = normalizeWarehousePalletWeights(palletsInput);
        const palletDeliveredStatusId = await resolvePalletStatusId(
            db.prisma,
            PALLET_STATUS.DELIVERED_BY_DRIVER,
        );

        const result = await db.prisma.$transaction(async (tx) => {
            const existingOrder = await tx.warehouseOrder.findUnique({
                where: { id: parsedOrderId },
                include: {
                    workflowStatus: true,
                },
            });
            if (!existingOrder) throw serviceError(404, 'Warehouse order not found');
            if (isSmallWarehouseOrder(existingOrder)) {
                throw serviceError(409, 'Warehouse pallet weights are available only for normal warehouse orders');
            }
            if (existingOrder.noPallets) throw serviceError(409, 'Warehouse order is in no-pallets mode');
            if (getStatusCode(existingOrder) !== WAREHOUSE_ORDER_STATUS.COLLECTING) {
                throw serviceError(409, 'Warehouse pallet weights can be saved only while the warehouse order is being collected', {
                    code: 'WAREHOUSE_PALLET_WEIGHTS_INVALID_STATUS',
                    currentStatus: getStatusCode(existingOrder),
                    requiredStatus: WAREHOUSE_ORDER_STATUS.COLLECTING,
                });
            }

            const existingPallets = await tx.pallet.findMany({
                where: {
                    warehouseOrderId: parsedOrderId,
                    ownerDepartmentId: null,
                },
                select: { id: true, name: true },
            });
            const palletsById = new Map(existingPallets.map((pallet) => [pallet.id, pallet]));
            const palletsByName = new Map(existingPallets.map((pallet) => [palletNameLookupKey(pallet.name), pallet]));
            const updates = [];
            const missingPallets = [];
            for (const palletInput of pallets) {
                const pallet = palletInput.palletId
                    ? palletsById.get(palletInput.palletId)
                    : palletsByName.get(palletNameLookupKey(palletInput.name));
                if (!pallet) {
                    missingPallets.push({
                        palletId: palletInput.palletId || undefined,
                        palletName: palletInput.name || undefined,
                    });
                    continue;
                }
                updates.push({ pallet, manualWeightKg: palletInput.manualWeightKg });
            }
            if (missingPallets.length) throw serviceError(404, 'Pallets not found', { missingPallets });

            const now = new Date();
            for (const update of updates) {
                await tx.pallet.update({
                    where: { id: update.pallet.id },
                    data: {
                        manualWeightKg: update.manualWeightKg,
                        statusId: palletDeliveredStatusId,
                        ready: true,
                        readyForTransportAt: now,
                        deliveredAt: now,
                        finishedAt: now,
                    },
                });
            }

            const updatedOrder = await tx.warehouseOrder.findUnique({
                where: { id: parsedOrderId },
                include: orderInclude(true, true),
            });
            return { order: updatedOrder, updatedPallets: updates };
        });

        result.updatedPallets.forEach(({ pallet }) => {
            broadcastPalletChange(result.order.id, {
                type: 'warehouse_pallet_status_changed',
                warehouseOrderId: result.order.id,
                palletName: pallet.name,
                status: PALLET_STATUS.DELIVERED_BY_DRIVER,
                statusLabel: 'Dostarczona przez kierowcę',
                ready: true,
            }, resolveSourceClientId(options));
        });
        const contractorLogoMap = await getContractorLogoMap([result.order.company]);

        return serializeOrder(result.order, baseDir, {
            includeItems: true,
            includeDepartmentReadiness: true,
            contractorLogoMap,
        });
    }

    return {
        createPackage,
        finishCollecting,
        finishPackage,
        getOrderDetails,
        itemIdsToStatusPayload,
        listReadyOrders,
        claimOrder,
        saveWarehousePalletWeights,
        updateItemsStatus,
    };
}

module.exports = createWarehouseExternalApiService;
