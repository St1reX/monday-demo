const fs = require('fs');
const path = require('path');
const {
    DEPARTMENT_ORDER_STATUS,
    ORDER_ITEM_STATUS,
    PALLET_STATUS,
    PRINT_JOB_STATUS,
    SHORTAGE_STATUS,
    WAREHOUSE_ORDER_ITEM_STATUS,
    WAREHOUSE_ORDER_STATUS,
    WAREHOUSE_PACKAGE_STATUS,
    WAREHOUSE_ORDER_TYPE,
    toWarehouseOrderItemStatusCode,
    toWarehouseOrderStatusCode,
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

function normalizeText(value) {
    if (value === null || value === undefined) return '';
    return String(value).trim();
}

function normalizeCompanyDisplayName(value) {
    const normalized = normalizeText(value).replace(/\s+/g, ' ');
    if (!normalized) return '';
    return normalized.charAt(0).toUpperCase() + normalized.slice(1);
}

function normalizeSku(value) {
    return normalizeText(value).toUpperCase();
}

const DEPARTMENT_SHORTCUT_SLUGS = {
    p: 'progi',
    b: 'blotniki',
    s: 'ss',
    o: 'opaski',
};

function normalizeLookupValue(value) {
    return normalizeText(value)
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/Ĺ‚/g, 'l')
        .replace(/Ĺ/g, 'L')
        .toLowerCase();
}

function departmentMatchesLookup(department, lookup) {
    if (!department || !lookup) return false;
    const shortcutSlug = DEPARTMENT_SHORTCUT_SLUGS[lookup];
    if (shortcutSlug && normalizeLookupValue(department.slug) === shortcutSlug) return true;

    return [department.slug, department.name, department.shortcut].some(
        (value) => normalizeLookupValue(value) === lookup,
    );
}

function findDepartmentByLookup(departments, departmentValue) {
    const lookup = normalizeLookupValue(departmentValue);
    if (!lookup) return null;

    const shortcutSlug = DEPARTMENT_SHORTCUT_SLUGS[lookup];
    if (shortcutSlug) {
        const shortcutDepartment = departments.find(
            (department) => normalizeLookupValue(department.slug) === shortcutSlug,
        );
        if (shortcutDepartment) return shortcutDepartment;
    }

    return departments.find((department) => departmentMatchesLookup(department, lookup)) || null;
}

function normalizeOrderSlug(value) {
    return normalizeText(value)
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/ł/g, 'l')
        .replace(/Ł/g, 'L')
        .replace(/[^a-zA-Z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .toLowerCase();
}

function parseQuantity(value) {
    const quantity = Number.parseInt(String(value ?? '').replace(',', '.'), 10);
    return Number.isFinite(quantity) && quantity > 0 ? quantity : 0;
}

function parseDate(value) {
    if (!value) return null;
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
}

function normalizeOrderType(value) {
    const normalized = normalizeText(value).toUpperCase();
    if (normalized === WAREHOUSE_ORDER_TYPE.SMALL) return WAREHOUSE_ORDER_TYPE.SMALL;
    return WAREHOUSE_ORDER_TYPE.BULK;
}

function isSmallWarehouseOrder(order) {
    return normalizeOrderType(order?.orderType) === WAREHOUSE_ORDER_TYPE.SMALL;
}

function parseOptionalNumber(value) {
    if (value === undefined || value === null || value === '') return null;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : NaN;
}

function toArray(value) {
    return Array.isArray(value) ? value : [];
}

function stripUndefined(record) {
    return Object.fromEntries(Object.entries(record).filter(([, value]) => value !== undefined));
}

function palletBaseWeight(type) {
    return type === 'Skrzynia' ? 65 : 25;
}

function normalizePackageName(value) {
    return normalizeText(value).replace(/\s+/g, ' ');
}

function getWarehouseGlsLabelsDir(baseDir) {
    return path.join(baseDir, 'data', 'uploads', 'warehouse-gls-labels');
}

function toPublicUploadPath(filePath) {
    const normalizedPath = normalizeText(filePath).replace(/\\/g, '/');
    const prefix = 'data/uploads/';

    if (!normalizedPath.startsWith(prefix)) {
        throw serviceError(500, 'Invalid upload storage path');
    }

    return `/uploads/${normalizedPath.slice(prefix.length)}`;
}

function resolveExistingUploadPath(baseDir, publicPath) {
    const normalizedPath = normalizeText(publicPath).replace(/\\/g, '/');
    const uploadsPrefix = '/uploads/';
    const storagePrefix = 'data/uploads/';
    let relativePath = '';

    if (normalizedPath.startsWith(uploadsPrefix)) {
        relativePath = normalizedPath.slice(uploadsPrefix.length);
    } else if (normalizedPath.startsWith(storagePrefix)) {
        relativePath = normalizedPath.slice(storagePrefix.length);
    }

    if (!relativePath) {
        throw serviceError(409, 'Nieprawidłowa ścieżka pliku etykiety GLS', {
            code: 'GLS_LABEL_PATH_INVALID',
            labelPath: publicPath,
        });
    }

    const uploadsRoot = path.resolve(baseDir, 'data', 'uploads');
    const fullPath = path.resolve(uploadsRoot, relativePath);

    if (!fullPath.startsWith(uploadsRoot + path.sep)) {
        throw serviceError(409, 'Nieprawidłowa ścieżka pliku etykiety GLS', {
            code: 'GLS_LABEL_PATH_INVALID',
            labelPath: publicPath,
        });
    }

    if (!fs.existsSync(fullPath)) {
        throw serviceError(409, 'Plik etykiety GLS nie istnieje. Wygeneruj etykietę ponownie.', {
            code: 'GLS_LABEL_FILE_MISSING',
            labelPath: publicPath,
        });
    }

    return fullPath;
}

function safeStorageName(value) {
    return (
        String(value || '')
            .trim()
            .replace(/[^a-zA-Z0-9._-]+/g, '-')
            .replace(/^-+|-+$/g, '') || 'entry'
    );
}

function persistGlsPackageArtifacts(
    baseDir,
    { order, pkg, trigger, request = null, response = null },
) {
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
    const labelExtension = safeStorageName(
        response?.labelExtension || response?.labelFormat || 'txt',
    ).toLowerCase();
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

function isPalletStatusLocked(statusCode) {
    return statusCode && statusCode !== PALLET_STATUS.IN_PROGRESS;
}

function isPalletLocked(pallet) {
    return isPalletStatusLocked(getStatusCode(pallet));
}

function palletReadyFromStatus(statusCode) {
    return isPalletStatusLocked(statusCode);
}

function getPalletStatusInput(input = {}) {
    const status = normalizeText(input.statusCode || input.status);
    if (status) return status;
    if (input.ready !== undefined) {
        return Boolean(input.ready)
            ? PALLET_STATUS.WAITING_FOR_DRIVER_PICKUP
            : PALLET_STATUS.IN_PROGRESS;
    }
    return undefined;
}

const WAREHOUSE_ORDER_STATUS_FLOW = Object.freeze([
    WAREHOUSE_ORDER_STATUS.NEW,
    WAREHOUSE_ORDER_STATUS.WAITING_FOR_LABELS,
    WAREHOUSE_ORDER_STATUS.PROBLEM,
    WAREHOUSE_ORDER_STATUS.READY_FOR_COLLECTION,
    WAREHOUSE_ORDER_STATUS.COLLECTING,
    WAREHOUSE_ORDER_STATUS.IN_PRODUCTION_SHORTAGES,
    WAREHOUSE_ORDER_STATUS.WAITING_FOR_TRANSPORT,
    WAREHOUSE_ORDER_STATUS.SHIPPED,
]);

function sumQuantity(items, predicate = () => true) {
    return toArray(items).reduce(
        (sum, item) => (predicate(item) ? sum + (item.quantity || 0) : sum),
        0,
    );
}

function activeDepartmentOrders(order) {
    return toArray(order.departmentOrders).filter((departmentOrder) => !departmentOrder.isArchived);
}

function isWarehouseOrderStatusMovingBackward(previousStatus, nextStatus) {
    const previousIndex = WAREHOUSE_ORDER_STATUS_FLOW.indexOf(previousStatus);
    const nextIndex = WAREHOUSE_ORDER_STATUS_FLOW.indexOf(nextStatus);

    if (previousIndex === -1 || nextIndex === -1) return false;

    return nextIndex < previousIndex;
}

function createWarehouseOrdersService({
    baseDir,
    db,
    distributionService,
    ordersBroadcast,
    warehouseBroadcast,
    warehouseMailNotifications,
    glsService,
}) {
    const workflowStatusesService = createWorkflowStatusesService({ db });

    async function resolvePalletStatusId(tx, status) {
        return workflowStatusesService.resolveStatusId(tx, STATUS_SCOPE.PALLET, status, {
            defaultCode: PALLET_STATUS.IN_PROGRESS,
        });
    }

    async function resolvePackageStatusId(tx, status) {
        return workflowStatusesService.resolveStatusId(tx, STATUS_SCOPE.WAREHOUSE_PACKAGE, status, {
            defaultCode: WAREHOUSE_PACKAGE_STATUS.NOT_READY,
        });
    }

    function serializeProduct(product) {
        if (!product) return null;
        return {
            id: product.id,
            sku: product.skuCode,
            model: product.model,
            warehousePosition: product.warehousePosition || null,
            department: product.department?.slug || null,
            departmentName: product.department?.name || null,
        };
    }

    function serializeItem(item) {
        const departmentItemPallet =
            toArray(item.departmentOrderItems).find((departmentItem) => departmentItem.pallet)
                ?.pallet || null;
        return {
            id: item.id,
            warehouseOrderId: item.warehouseOrderId,
            productId: item.productId,
            sku: item.product?.skuCode || null,
            model: item.product?.model || null,
            warehousePosition: item.product?.warehousePosition || null,
            palletId: item.palletId || departmentItemPallet?.id || null,
            palletName: item.pallet?.name || departmentItemPallet?.name || null,
            packageId: item.packageId || null,
            packageName: item.package?.name || null,
            department: item.product?.department?.slug || null,
            departmentName: item.product?.department?.name || null,
            quantity: item.quantity,
            status: getStatusCode(item),
            statusLabel: getStatusLabel(item),
            errorReason: item.errorReason || null,
            sortOrder: item.sortOrder,
            createdAt: item.createdAt,
            updatedAt: item.updatedAt,
        };
    }

    function isDepartmentItemCompleted(item, departmentSlug) {
        if (item?.workflowStatus?.isTerminal) return true;
        const statusCode = getStatusCode(item);
        if (!statusCode) return false;
        if (departmentSlug === 'blotniki' || departmentSlug === 'ss') {
            return statusCode === ORDER_ITEM_STATUS.PACKED;
        }
        return statusCode === ORDER_ITEM_STATUS.DONE;
    }

    function relatedDepartmentOrderIdsFromPallet(pallet) {
        return [
            ...new Set([
                ...toArray(pallet?.assignments)
                    .map((assignment) => assignment.orderId)
                    .filter(Boolean),
                ...toArray(pallet?.items)
                    .map((item) => item.orderId)
                    .filter(Boolean),
            ]),
        ];
    }

    async function syncDepartmentOrderReadinessFromWarehousePallet(pallet) {
        const orderIds = relatedDepartmentOrderIdsFromPallet(pallet);
        if (!orderIds.length) return [];

        const sentStatusId = await workflowStatusesService.resolveStatusId(
            db.prisma,
            STATUS_SCOPE.DEPARTMENT_ORDER,
            DEPARTMENT_ORDER_STATUS.SENT_TO_WAREHOUSE,
        );
        const productionReadyStatusId = await workflowStatusesService.resolveStatusId(
            db.prisma,
            STATUS_SCOPE.WAREHOUSE_ITEM,
            WAREHOUSE_ORDER_ITEM_STATUS.PRODUCTION_READY,
        );

        const changedOrders = [];
        const orders = await db.prisma.order.findMany({
            where: { id: { in: orderIds }, isArchived: false },
            include: {
                workflowStatus: true,
                department: { select: { id: true, slug: true, name: true } },
                items: { include: { workflowStatus: true } },
                palletAssignments: {
                    include: { pallet: { include: { workflowStatus: true } } },
                },
            },
        });

        for (const order of orders) {
            const status = getStatusCode(order) || DEPARTMENT_ORDER_STATUS.ACTIVE;
            const departmentSlug = order.department?.slug || null;
            const items = toArray(order.items);
            const pallets = toArray(order.palletAssignments)
                .map((assignment) => assignment.pallet)
                .filter(
                    (entry) =>
                        entry && Number(entry.ownerDepartmentId) === Number(order.departmentId),
                );
            const allItemsReady =
                items.length > 0 &&
                items.every(
                    (item) =>
                        isDepartmentItemCompleted(item, departmentSlug) &&
                        item.finishedAt &&
                        item.palletId,
                );
            const allPalletsDelivered =
                pallets.length > 0 &&
                pallets.every(
                    (entry) => getStatusCode(entry) === PALLET_STATUS.DELIVERED_BY_DRIVER,
                );
            if (
                status === DEPARTMENT_ORDER_STATUS.SENT_TO_WAREHOUSE ||
                !allItemsReady ||
                !allPalletsDelivered
            )
                continue;

            await db.prisma.order.update({
                where: { id: order.id },
                data: { statusId: sentStatusId },
            });

            const sourceItemIds = items
                .map((item) => item.sourceWarehouseOrderItemId)
                .filter((id) => Number.isInteger(id));
            if (sourceItemIds.length) {
                await db.prisma.warehouseOrderItem.updateMany({
                    where: { id: { in: sourceItemIds } },
                    data: { statusId: productionReadyStatusId },
                });
            }

            changedOrders.push({
                id: order.id,
                legacyId: order.legacyId,
                name: order.name,
                department: order.department,
                sourceWarehouseOrderId: order.sourceWarehouseOrderId,
                status: DEPARTMENT_ORDER_STATUS.SENT_TO_WAREHOUSE,
            });
        }

        return changedOrders;
    }

    function isWarehouseItemReadyForSummary(item) {
        const statusCode = getStatusCode(item);
        return (
            statusCode === WAREHOUSE_ORDER_ITEM_STATUS.COLLECTED ||
            statusCode === WAREHOUSE_ORDER_ITEM_STATUS.PRODUCTION_READY
        );
    }

    function serializeDepartmentProgress(order) {
        const departmentOrders = activeDepartmentOrders(order);
        return departmentOrders.map((departmentOrder) => {
            const items = toArray(departmentOrder.items);
            const departmentSlug = departmentOrder.department?.slug || null;
            const totalQuantity = sumQuantity(items);
            const completedQuantity = sumQuantity(items, (item) =>
                isDepartmentItemCompleted(item, departmentSlug),
            );

            return {
                id: departmentOrder.id,
                orderNumber: departmentOrder.legacyId,
                department: departmentOrder.department?.slug || null,
                departmentName:
                    departmentOrder.department?.name || departmentOrder.department?.slug || null,
                status: getStatusCode(departmentOrder),
                statusLabel: getStatusLabel(departmentOrder),
                isReadyForWarehouse:
                    getStatusCode(departmentOrder) === DEPARTMENT_ORDER_STATUS.SENT_TO_WAREHOUSE,
                totalQuantity,
                completedQuantity,
                itemCount: items.length,
            };
        });
    }

    function serializePalletProgress(order) {
        const pallets = toArray(order.pallets);
        return {
            total: pallets.length,
            ready: pallets.filter(
                (pallet) => getStatusCode(pallet) === PALLET_STATUS.DELIVERED_BY_DRIVER,
            ).length,
        };
    }

    function serializePackageProgress(order) {
        const packages = toArray(order.packages);
        return {
            total: packages.length,
            ready: packages.filter((pkg) => getStatusCode(pkg) === WAREHOUSE_PACKAGE_STATUS.READY)
                .length,
            labeled: packages.filter((pkg) => pkg.glsLabelPath || pkg.glsParcelNumber).length,
            printed: packages.filter((pkg) => pkg.printedAt).length,
        };
    }

    function serializePackage(pkg) {
        const items = toArray(pkg.items).map(serializeItem);
        const availableItems = toArray(pkg.availableOrderItems).map(serializePalletAvailableItem);
        const manualWeightKg = pkg.weightKg ?? null;
        const productsWeightKg = packageProductsWeight(pkg.items);
        const totalWeightKg = manualWeightKg ?? productsWeightKg;
        return {
            id: pkg.id,
            warehouseOrderId: pkg.warehouseOrderId,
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
            sortOrder: pkg.sortOrder,
            createdAt: pkg.createdAt,
            updatedAt: pkg.updatedAt,
            items,
            availableItems,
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

    function serializePalletItem(item) {
        const quantity = item.quantity || 0;
        const weight = Number(item.product?.weightKg || 0);
        const isWarehouseItem = Boolean(item.warehouseOrderId);
        return {
            id: item.id,
            sourceType: isWarehouseItem ? 'warehouse' : 'department',
            orderId: item.orderId || null,
            warehouseOrderId: item.warehouseOrderId || null,
            productId: item.productId || null,
            department: isWarehouseItem
                ? item.product?.department?.slug || null
                : item.order?.department?.slug || null,
            departmentName: isWarehouseItem
                ? item.product?.department?.name || item.product?.department?.slug || null
                : item.order?.department?.name || item.order?.department?.slug || null,
            orderNumber: isWarehouseItem
                ? item.warehouseOrder?.orderNumber || null
                : item.order?.legacyId || null,
            sku: item.product?.skuCode || null,
            model: item.product?.model || null,
            quantity,
            weightKg: weight,
            totalWeightKg: weight * quantity,
            status: getStatusCode(item),
            statusLabel: getStatusLabel(item),
            errorReason: item.errorReason || null,
            lastModified: item.updatedAt?.getTime?.() || null,
            currentPackageId: item.packageId || null,
            currentPackageName: item.package?.name || '',
        };
    }

    function serializePalletAvailableItem(item) {
        const quantity = item.quantity || 0;
        const weight = Number(item.product?.weightKg || 0);
        const isWarehouseItem = Boolean(item.warehouseOrderId);
        return {
            id: item.id,
            sourceType: isWarehouseItem ? 'warehouse' : 'department',
            orderId: item.orderId || null,
            warehouseOrderId: item.warehouseOrderId || null,
            productId: item.productId || null,
            currentPalletId: item.palletId || null,
            currentPalletName: item.pallet?.name || '',
            department: isWarehouseItem
                ? item.product?.department?.slug || null
                : item.order?.department?.slug || null,
            departmentName: isWarehouseItem
                ? item.product?.department?.name || item.product?.department?.slug || null
                : item.order?.department?.name || item.order?.department?.slug || null,
            orderNumber: isWarehouseItem
                ? item.warehouseOrder?.orderNumber || null
                : item.order?.legacyId || null,
            sku: item.product?.skuCode || null,
            model: item.product?.model || null,
            quantity,
            weightKg: weight,
            totalWeightKg: weight * quantity,
            status: getStatusCode(item),
            statusLabel: getStatusLabel(item),
            errorReason: item.errorReason || null,
            lastModified: item.updatedAt?.getTime?.() || null,
            currentPackageId: item.packageId || null,
            currentPackageName: item.package?.name || '',
        };
    }

    function serializePalletAssignment(assignment) {
        return {
            orderId: assignment.orderId,
            assignedAt: assignment.assignedAt,
            assignedBy: assignment.assignedBy?.username || null,
            department: assignment.order?.department?.slug || null,
            departmentName:
                assignment.order?.department?.name || assignment.order?.department?.slug || null,
            orderNumber: assignment.order?.legacyId || null,
        };
    }

    function serializePallet(pallet) {
        const items = [
            ...toArray(pallet.warehouseItems)
                .filter((item) => getStatusCode(item) !== WAREHOUSE_ORDER_ITEM_STATUS.ERROR)
                .map(serializePalletItem),
            ...toArray(pallet.items).map(serializePalletItem),
        ];
        const assignedOrderIds = new Set(
            toArray(pallet.assignments).map((assignment) => assignment.orderId),
        );
        const currentItemIds = new Set(items.map((item) => `${item.sourceType}:${item.id}`));
        const availableItems = toArray(pallet.availableOrderItems)
            .filter((item) => {
                const key = `${item.warehouseOrderId ? 'warehouse' : 'department'}:${item.id}`;
                if (item.warehouseOrderId) return !currentItemIds.has(key);
                return assignedOrderIds.has(item.orderId) && !currentItemIds.has(key);
            })
            .map(serializePalletAvailableItem);
        const productsWeight = items.reduce((sum, item) => sum + (item.totalWeightKg || 0), 0);
        const extraWeight = Number(pallet.extraWeight || 0);
        const baseWeight = palletBaseWeight(pallet.type);
        const manualWeightKg =
            pallet.manualWeightKg === null || pallet.manualWeightKg === undefined
                ? null
                : Number(pallet.manualWeightKg);
        const totalWeightKg = Number.isFinite(manualWeightKg)
            ? manualWeightKg
            : baseWeight + productsWeight + extraWeight;
        return {
            id: pallet.id,
            warehouseOrderId: pallet.warehouseOrderId,
            ownerDepartmentId: pallet.ownerDepartmentId,
            ownerDepartment: pallet.ownerDepartment?.slug || null,
            ownerDepartmentName: pallet.ownerDepartment?.name || null,
            ownerUserId: pallet.ownerUserId || null,
            owner: pallet.ownerUser?.username || null,
            ownerName: pallet.ownerUser?.username || null,
            origin: pallet.ownerDepartmentId ? 'department' : 'warehouse',
            name: pallet.name,
            type: pallet.type || '',
            weight: pallet.weight,
            extraWeight: pallet.extraWeight,
            manualWeightKg,
            status: getStatusCode(pallet) || PALLET_STATUS.IN_PROGRESS,
            statusLabel: getStatusLabel(pallet) || '',
            statusColor: pallet.workflowStatus?.color || '',
            locked: isPalletLocked(pallet),
            ready: palletReadyFromStatus(getStatusCode(pallet)),
            readyForTransportAt: pallet.readyForTransportAt || null,
            pickedUpAt: pallet.pickedUpAt || null,
            deliveredAt: pallet.deliveredAt || null,
            pickedUpById: pallet.pickedUpById || null,
            deliveredById: pallet.deliveredById || null,
            pickedUpBy: pallet.pickedUpBy?.username || null,
            deliveredBy: pallet.deliveredBy?.username || null,
            finishedAt: pallet.finishedAt,
            sortOrder: pallet.sortOrder,
            assignments: toArray(pallet.assignments).map(serializePalletAssignment),
            items,
            availableItems,
            summary: {
                itemCount: items.length,
                quantity: items.reduce((sum, item) => sum + (item.quantity || 0), 0),
                baseWeightKg: baseWeight,
                productsWeightKg: productsWeight,
                manualWeightKg,
                totalWeightKg,
                isManualWeight: Number.isFinite(manualWeightKg),
            },
        };
    }

    function palletInclude() {
        return {
            ownerDepartment: { select: { id: true, slug: true, name: true } },
            ownerUser: { select: { id: true, username: true } },
            pickedUpBy: { select: { id: true, username: true } },
            deliveredBy: { select: { id: true, username: true } },
            workflowStatus: true,
            warehouseOrder: {
                include: {
                    departmentOrders: {
                        where: { isArchived: false },
                        select: { id: true },
                    },
                },
            },
            assignments: {
                include: {
                    assignedBy: { select: { username: true } },
                    order: {
                        include: {
                            department: { select: { slug: true, name: true } },
                        },
                    },
                },
                orderBy: [{ assignedAt: 'asc' }],
            },
            items: {
                include: {
                    product: true,
                    workflowStatus: true,
                    order: {
                        include: {
                            department: { select: { slug: true, name: true } },
                        },
                    },
                },
                orderBy: [{ orderId: 'asc' }, { sortOrder: 'asc' }, { id: 'asc' }],
            },
            warehouseItems: {
                include: {
                    product: {
                        include: {
                            department: { select: { slug: true, name: true } },
                        },
                    },
                    pallet: { select: { id: true, name: true } },
                    warehouseOrder: { select: { orderNumber: true } },
                    workflowStatus: true,
                },
                orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
            },
        };
    }

    async function attachAvailableOrderItems(pallets, tx = db.prisma) {
        const list = Array.isArray(pallets) ? pallets : [pallets].filter(Boolean);
        const orderIds = [
            ...new Set(
                list.flatMap((pallet) =>
                    toArray(pallet.assignments).map((assignment) => assignment.orderId),
                ),
            ),
        ];
        const items = orderIds.length
            ? await tx.orderItem.findMany({
                  where: { orderId: { in: orderIds } },
                  include: {
                      pallet: { select: { id: true, name: true } },
                      product: true,
                      workflowStatus: true,
                      order: {
                          include: {
                              department: { select: { slug: true, name: true } },
                          },
                      },
                  },
                  orderBy: [{ orderId: 'asc' }, { sortOrder: 'asc' }, { id: 'asc' }],
              })
            : [];
        const splitStateByWarehouseOrderId = new Map();
        const warehouseOrderIdsForSplitState = [
            ...new Set(
                list
                    .filter((pallet) => pallet.warehouseOrderId)
                    .map((pallet) => pallet.warehouseOrderId),
            ),
        ];
        if (warehouseOrderIdsForSplitState.length) {
            const orders = await tx.warehouseOrder.findMany({
                where: { id: { in: warehouseOrderIdsForSplitState } },
                select: {
                    id: true,
                    departmentOrders: {
                        where: { isArchived: false },
                        select: { id: true },
                    },
                },
            });
            orders.forEach((order) => {
                splitStateByWarehouseOrderId.set(order.id, order.departmentOrders.length > 0);
            });
        }

        const warehouseOrderIds = warehouseOrderIdsForSplitState.filter(
            (warehouseOrderId) => !splitStateByWarehouseOrderId.get(warehouseOrderId),
        );
        const warehouseItems = warehouseOrderIds.length
            ? await tx.warehouseOrderItem.findMany({
                  where: {
                      warehouseOrderId: { in: warehouseOrderIds },
                      workflowStatus: { code: WAREHOUSE_ORDER_ITEM_STATUS.NOT_COLLECTED },
                  },
                  include: {
                      pallet: { select: { id: true, name: true } },
                      product: {
                          include: {
                              department: { select: { slug: true, name: true } },
                          },
                      },
                      warehouseOrder: { select: { orderNumber: true } },
                      workflowStatus: true,
                  },
                  orderBy: [{ warehouseOrderId: 'asc' }, { sortOrder: 'asc' }, { id: 'asc' }],
              })
            : [];
        const itemsByOrderId = new Map();
        items.forEach((item) => {
            if (!itemsByOrderId.has(item.orderId)) itemsByOrderId.set(item.orderId, []);
            itemsByOrderId.get(item.orderId).push(item);
        });
        const warehouseItemsByOrderId = new Map();
        warehouseItems.forEach((item) => {
            if (!warehouseItemsByOrderId.has(item.warehouseOrderId))
                warehouseItemsByOrderId.set(item.warehouseOrderId, []);
            warehouseItemsByOrderId.get(item.warehouseOrderId).push(item);
        });

        list.forEach((pallet) => {
            const departmentItems = toArray(pallet.assignments).flatMap(
                (assignment) => itemsByOrderId.get(assignment.orderId) || [],
            );
            const isAfterSplit = splitStateByWarehouseOrderId.get(pallet.warehouseOrderId);
            const masterItems = !isAfterSplit
                ? warehouseItemsByOrderId.get(pallet.warehouseOrderId) || []
                : [];
            pallet.availableOrderItems = [...masterItems, ...departmentItems];
        });
        return pallets;
    }

    async function attachAvailablePackageItems(packages, warehouseOrderId, tx = db.prisma) {
        const list = Array.isArray(packages) ? packages : [packages].filter(Boolean);
        const orderId = Number.parseInt(warehouseOrderId, 10);
        if (!list.length || !Number.isFinite(orderId)) return packages;

        const items = await tx.warehouseOrderItem.findMany({
            where: {
                warehouseOrderId: orderId,
                OR: [
                    { workflowStatus: { code: WAREHOUSE_ORDER_ITEM_STATUS.NOT_COLLECTED } },
                    {
                        packageId: null,
                        workflowStatus: { code: WAREHOUSE_ORDER_ITEM_STATUS.COLLECTED },
                    },
                ],
            },
            include: {
                package: { select: { id: true, name: true } },
                product: {
                    include: {
                        department: { select: { slug: true, name: true } },
                    },
                },
                warehouseOrder: { select: { orderNumber: true } },
                workflowStatus: true,
            },
            orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
        });

        list.forEach((pkg) => {
            pkg.availableOrderItems = items.filter((item) => item.packageId !== pkg.id);
        });
        return packages;
    }

    async function hasActiveDepartmentOrders(tx, warehouseOrderId) {
        const count = await tx.order.count({
            where: {
                sourceWarehouseOrderId: warehouseOrderId,
                isArchived: false,
            },
        });
        return count > 0;
    }

    async function getCollectedWarehouseItemStatusId(tx = db.prisma) {
        return workflowStatusesService.resolveStatusId(
            tx,
            STATUS_SCOPE.WAREHOUSE_ITEM,
            WAREHOUSE_ORDER_ITEM_STATUS.COLLECTED,
        );
    }

    async function getWarehouseItemErrorStatusId(tx = db.prisma) {
        return workflowStatusesService.resolveStatusId(
            tx,
            STATUS_SCOPE.WAREHOUSE_ITEM,
            WAREHOUSE_ORDER_ITEM_STATUS.ERROR,
        );
    }

    async function ensureDefaultWarehousePallet(tx, warehouseOrderId) {
        const existingM01 = await tx.pallet.findFirst({
            where: {
                warehouseOrderId,
                ownerDepartmentId: null,
                name: 'M01',
            },
            select: { id: true },
        });
        if (existingM01) return existingM01;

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

    async function ensureDefaultWarehousePackage(tx, warehouseOrderId) {
        const existingPackage = await tx.warehouseOrderPackage.findFirst({
            where: { warehouseOrderId },
            orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
            select: { id: true },
        });
        if (existingPackage) return existingPackage;

        return tx.warehouseOrderPackage.create({
            data: {
                warehouseOrderId,
                statusId: await resolvePackageStatusId(tx, WAREHOUSE_PACKAGE_STATUS.NOT_READY),
                name: await nextPackageName(tx, warehouseOrderId),
                sortOrder: 0,
            },
            select: { id: true },
        });
    }

    async function getWarehouseItemInProductionStatusId(tx = db.prisma) {
        return workflowStatusesService.resolveStatusId(
            tx,
            STATUS_SCOPE.WAREHOUSE_ITEM,
            WAREHOUSE_ORDER_ITEM_STATUS.IN_PRODUCTION,
        );
    }

    async function loadPalletWithDetails(palletId) {
        const pallet = await db.prisma.pallet.findUnique({
            where: { id: palletId },
            include: {
                ...palletInclude(),
            },
        });
        await attachAvailableOrderItems(pallet);
        return pallet;
    }

    function broadcastDepartmentOrdersArchiveState(order, type) {
        if (!ordersBroadcast) return;
        toArray(order.departmentOrders).forEach((departmentOrder) => {
            const department = departmentOrder.department?.slug;
            if (!department) return;
            ordersBroadcast.broadcastDepartmentMenuUpdate(department, {
                type,
                department,
                orderId: departmentOrder.legacyId,
                warehouseOrderId: order.id,
            });
        });
    }

    function broadcastShortagesArchiveState(shortages, type, sourceClientId = null) {
        if (!ordersBroadcast) return;
        const options = sourceClientId ? { excludeClientId: sourceClientId } : {};
        toArray(shortages).forEach((shortage) => {
            const department = shortage.department?.slug;
            if (!department || !shortage.shortageId) return;
            const order = {
                id: shortage.shortageId,
                SKU: shortage.skuCode || '',
                Nazwa: shortage.productName || shortage.skuCode || '',
                Sztuki: shortage.quantity || 1,
                Status: shortage.workflowStatus?.label || shortage.workflowStatus?.name || '',
                StatusCode: shortage.workflowStatus?.code || '',
                timestamp: shortage.timestamp || new Date().toISOString(),
                sourceWarehouseOrderId: shortage.sourceWarehouseOrderId || null,
                sourceWarehouseOrderItemId: shortage.sourceWarehouseOrderItemId || null,
                warehouseOrderNumber: shortage.sourceWarehouseOrder?.orderNumber || '',
                department,
            };
            const payload = {
                type,
                department,
                tab: `braki_orders_${department}`,
                archiveTable: 'braki_archive_orders',
                orderId: shortage.shortageId,
                order,
                warehouseOrderId: shortage.sourceWarehouseOrderId || null,
                warehouseOrderItemId: shortage.sourceWarehouseOrderItemId || null,
                warehouseOrderNumber: shortage.sourceWarehouseOrder?.orderNumber || '',
                productLabel: shortage.skuCode || shortage.productName || '',
                ...(sourceClientId ? { sourceClientId } : {}),
            };
            ordersBroadcast.broadcastViewUpdate(
                `${department}-braki`,
                payload.tab,
                payload,
                options,
            );
            ordersBroadcast.broadcastViewUpdate(
                'all-braki',
                'all',
                { ...payload, tab: 'all' },
                options,
            );
            if (type === 'order_archived') {
                ordersBroadcast.broadcastViewUpdate(
                    'braki-archive',
                    'braki_archive_orders',
                    payload,
                    options,
                );
            }
        });
    }

    async function getTerminalShortageStatusIds(tx = db.prisma) {
        const statuses = await tx.workflowStatus.findMany({
            where: {
                scope: STATUS_SCOPE.SHORTAGE,
                code: { in: [SHORTAGE_STATUS.DONE, SHORTAGE_STATUS.ARCHIVED] },
            },
            select: { id: true },
        });
        return statuses.map((status) => status.id);
    }

    function activeWarehouseShortageWhere(warehouseOrderId, terminalStatusIds = []) {
        return {
            sourceWarehouseOrderId: warehouseOrderId,
            isArchived: false,
            ...(terminalStatusIds.length ? { statusId: { notIn: terminalStatusIds } } : {}),
        };
    }

    function restoreWarehouseShortageWhere(warehouseOrderId, archivedAt, terminalStatusIds = []) {
        return {
            sourceWarehouseOrderId: warehouseOrderId,
            isArchived: true,
            archivedAt,
            ...(terminalStatusIds.length ? { statusId: { notIn: terminalStatusIds } } : {}),
        };
    }

    function shouldBroadcastWarehouseStatusChange(previousStatus, nextStatus) {
        if (!previousStatus || previousStatus === nextStatus) return false;
        if (
            [WAREHOUSE_ORDER_STATUS.WAITING_FOR_TRANSPORT, WAREHOUSE_ORDER_STATUS.SHIPPED].includes(
                previousStatus,
            ) &&
            nextStatus !== WAREHOUSE_ORDER_STATUS.SHIPPED
        ) {
            return false;
        }
        return true;
    }

    function broadcastWarehouseOrderStatusChange(order, previousStatus, sourceClientId = null) {
        if (!ordersBroadcast) return;
        const nextStatus = getStatusCode(order);
        if (!shouldBroadcastWarehouseStatusChange(previousStatus, nextStatus)) return;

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
        ordersBroadcast.broadcastViewUpdate(
            'warehouse-order-detail',
            String(order.id),
            payload,
            options,
        );
    }

    function notifyWarehouseItemError(item) {
        warehouseMailNotifications?.notifyWarehouseItemErrorDetached({ item });
    }

    function warehouseErrorItemInclude() {
        return {
            workflowStatus: true,
            warehouseOrder: { select: { id: true, orderNumber: true, orderType: true } },
            product: { include: { department: { select: { slug: true, name: true } } } },
            pallet: { select: { id: true, name: true } },
            package: { select: { id: true, name: true } },
        };
    }

    function serializeOrder(order, { includeItems = false } = {}) {
        const items = toArray(order.items);
        const itemCount = new Set(items.map((item) => item.productId || item.id)).size;
        const collectedCount = items.filter(
            (item) => getStatusCode(item) === WAREHOUSE_ORDER_ITEM_STATUS.COLLECTED,
        ).length;
        const readyCount = items.filter(isWarehouseItemReadyForSummary).length;
        const notCollectedCount = items.filter(
            (item) => getStatusCode(item) === WAREHOUSE_ORDER_ITEM_STATUS.NOT_COLLECTED,
        ).length;
        const totalQuantity = sumQuantity(items);
        const collectedQuantity = sumQuantity(
            items,
            (item) => getStatusCode(item) === WAREHOUSE_ORDER_ITEM_STATUS.COLLECTED,
        );
        const readyQuantity = sumQuantity(items, isWarehouseItemReadyForSummary);
        const notCollectedQuantity = sumQuantity(
            items,
            (item) => getStatusCode(item) === WAREHOUSE_ORDER_ITEM_STATUS.NOT_COLLECTED,
        );

        return {
            id: order.id,
            orderNumber: order.orderNumber,
            publicShareToken: order.publicShareToken || null,
            company: order.company,
            orderType: normalizeOrderType(order.orderType),
            isSmallOrder: isSmallWarehouseOrder(order),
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
            counts: {
                itemCount,
                collectedCount,
                readyCount,
                notCollectedCount,
                totalQuantity,
                collectedQuantity,
                readyQuantity,
                notCollectedQuantity,
            },
            departmentProgress: serializeDepartmentProgress(order),
            palletProgress: serializePalletProgress(order),
            packageProgress: serializePackageProgress(order),
            pallets: Array.isArray(order.pallets) ? order.pallets.map(serializePallet) : undefined,
            packages: Array.isArray(order.packages)
                ? order.packages.map(serializePackage)
                : undefined,
            ...(includeItems ? { items: items.map(serializeItem) } : {}),
        };
    }

    function packageInclude() {
        return {
            workflowStatus: true,
            items: {
                include: {
                    workflowStatus: true,
                    product: { include: { department: { select: { slug: true, name: true } } } },
                    pallet: { select: { id: true, name: true } },
                    package: { select: { id: true, name: true } },
                    departmentOrderItems: {
                        include: {
                            pallet: { select: { id: true, name: true } },
                        },
                    },
                },
                orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
            },
        };
    }

    function serializeContractorOrder(order) {
        const serializedOrder = serializeOrder(order, { includeItems: true });
        const sourceItems = toArray(order.items);
        const pallets = toArray(serializedOrder.pallets);
        const packages = toArray(serializedOrder.packages);
        const smallOrder = isSmallWarehouseOrder(order);
        const containers = smallOrder ? packages : pallets;
        const totalQuantity = serializedOrder.counts?.totalQuantity || 0;
        const readyQuantity = serializedOrder.counts?.readyQuantity || 0;
        const orderReady = totalQuantity > 0 && readyQuantity >= totalQuantity;
        const items = toArray(serializedOrder.items).map((item, index) => {
            const ready = isWarehouseItemReadyForSummary(sourceItems[index]);
            return {
                sku: item.sku,
                model: item.model,
                warehousePosition: item.warehousePosition,
                departmentName: item.departmentName,
                quantity: item.quantity,
                readiness: ready ? 'ready' : 'production',
                readinessLabel: ready ? 'Gotowe' : 'W produkcji',
                palletName: smallOrder ? item.packageName : item.palletName,
                packageName: item.packageName,
            };
        });
        const totalWeightKg = containers.reduce(
            (sum, container) => sum + Number(container.summary?.totalWeightKg || 0),
            0,
        );

        return {
            orderNumber: serializedOrder.orderNumber,
            company: serializedOrder.company,
            isSmallOrder: smallOrder,
            readiness: orderReady ? 'ready' : 'production',
            readinessLabel: orderReady ? 'Gotowe' : 'W produkcji',
            dateTo: serializedOrder.dateTo,
            readyAt: serializedOrder.readyAt,
            updatedAt: serializedOrder.updatedAt,
            counts: serializedOrder.counts,
            summary: {
                palletCount: smallOrder ? packages.length : pallets.length,
                readyPalletCount: smallOrder
                    ? packages.filter((pkg) => pkg.ready).length
                    : pallets.filter(
                          (pallet) => getStatusCode(pallet) === PALLET_STATUS.DELIVERED_BY_DRIVER,
                      ).length,
                packageCount: packages.length,
                readyPackageCount: packages.filter((pkg) => pkg.ready).length,
                totalWeightKg,
            },
            pallets: smallOrder
                ? []
                : pallets.map((pallet) => ({
                      name: pallet.name,
                      type: pallet.type,
                      status: pallet.status,
                      statusLabel: pallet.statusLabel,
                      statusColor: pallet.statusColor,
                      locked: Boolean(pallet.locked),
                      ready: pallet.ready,
                      readiness: pallet.ready ? 'ready' : 'production',
                      readinessLabel:
                          pallet.statusLabel ||
                          (pallet.ready ? 'Czeka na odbiór kierowcy' : 'W trakcie'),
                      finishedAt: pallet.finishedAt,
                      summary: {
                          quantity: pallet.summary?.quantity || 0,
                          itemCount: pallet.summary?.itemCount || 0,
                          totalWeightKg: pallet.summary?.totalWeightKg || 0,
                          isManualWeight: Boolean(pallet.summary?.isManualWeight),
                      },
                  })),
            packages: packages.map((pkg) => ({
                name: pkg.name,
                status: pkg.status,
                statusLabel: pkg.statusLabel,
                statusColor: pkg.statusColor,
                ready: pkg.ready,
                readiness: pkg.ready ? 'ready' : 'production',
                readinessLabel: pkg.statusLabel || (pkg.ready ? 'Gotowa' : 'W trakcie'),
                finishedAt: pkg.glsLabelCreatedAt || pkg.updatedAt,
                glsParcelNumber: pkg.glsParcelNumber,
                summary: {
                    quantity: pkg.summary?.quantity || 0,
                    itemCount: pkg.summary?.itemCount || 0,
                    totalWeightKg: pkg.summary?.totalWeightKg || 0,
                    isManualWeight: Boolean(pkg.summary?.isManualWeight),
                },
            })),
            items,
        };
    }

    function normalizeProductDefinitions(productDefinitions) {
        if (!productDefinitions) return new Map();

        const definitions = Array.isArray(productDefinitions)
            ? productDefinitions
            : Object.entries(productDefinitions).map(([sku, definition]) => ({
                  sku,
                  ...definition,
              }));

        return new Map(
            definitions
                .map((definition) => {
                    const sku = normalizeSku(definition.sku || definition.SKU || definition.id);
                    return sku ? [sku, definition] : null;
                })
                .filter(Boolean),
        );
    }

    function normalizeItems(items) {
        return toArray(items).map((item, index) => {
            const sku = normalizeSku(item.sku || item.SKU || item.Kod || item.id);
            const quantity = parseQuantity(
                item.quantity ?? item.qty ?? item['Ilość'] ?? item.Ilosc ?? item.Sztuki,
            );
            const department = normalizeText(item.department || item.dept).toLowerCase();
            return {
                sku,
                quantity,
                department,
                sortOrder: Number.isFinite(Number(item.sortOrder)) ? Number(item.sortOrder) : index,
            };
        });
    }

    async function getDepartment(tx, departmentValue) {
        const departments = await tx.department.findMany({
            select: { id: true, slug: true, name: true, shortcut: true },
        });

        return findDepartmentByLookup(departments, departmentValue);
    }

    async function loadProductsBySku(tx, skus) {
        const uniqueSkus = [...new Set(skus.filter(Boolean))];
        if (uniqueSkus.length === 0) return new Map();

        const products = await tx.product.findMany({
            where: { skuCode: { in: uniqueSkus } },
            include: { department: { select: { slug: true, name: true, shortcut: true } } },
        });

        const productsBySku = new Map();
        products.forEach((product) => {
            const sku = normalizeSku(product.skuCode);
            if (!productsBySku.has(sku)) productsBySku.set(sku, []);
            productsBySku.get(sku).push(product);
        });
        return productsBySku;
    }

    function pickProductForItem(products, item, definition) {
        if (!products || products.length === 0) return null;
        if (products.length === 1) return products[0];

        const requestedDepartment = normalizeLookupValue(
            item.department || definition?.department || definition?.dept,
        );
        if (!requestedDepartment) return { ambiguous: true, products };

        const shortcutSlug = DEPARTMENT_SHORTCUT_SLUGS[requestedDepartment];
        const product = shortcutSlug
            ? products.find(
                  (entry) => normalizeLookupValue(entry.department?.slug) === shortcutSlug,
              )
            : products.find((entry) =>
                  departmentMatchesLookup(entry.department, requestedDepartment),
              );
        return product || { ambiguous: true, products };
    }

    async function createProductFromDefinition(tx, sku, definition) {
        const departmentValue = definition?.department || definition?.dept;
        const model = normalizeText(definition?.model || definition?.name || definition?.Nazwa);
        if (!departmentValue || !model) {
            return {
                error: {
                    sku,
                    reason: 'MISSING_PRODUCT_DEFINITION',
                    message:
                        'Produkt nie istnieje. Do utworzenia produktu wymagane są nazwa oraz dział.',
                },
            };
        }

        const department = await getDepartment(tx, departmentValue);
        if (!department) {
            return {
                error: {
                    sku,
                    reason: 'INVALID_DEPARTMENT',
                    department: departmentValue,
                    message: `Nie znaleziono działu "${departmentValue}". Podaj slug, nazwę albo skrót działu.`,
                },
            };
        }

        const existing = await tx.product.findUnique({
            where: { skuCode: sku },
            include: { department: { select: { slug: true, name: true } } },
        });
        if (existing) return { product: existing };

        const product = await tx.product.create({
            data: {
                departmentId: department.id,
                skuCode: sku,
                model,
                dimension: normalizeText(definition?.dimension || definition?.Wymiar),
                weightKg:
                    Number.parseFloat(String(definition?.weight || definition?.weightKg || '')) ||
                    0,
            },
            include: { department: { select: { slug: true, name: true } } },
        });
        return { product };
    }

    async function validateNewProductDefinition(tx, sku, definition) {
        const departmentValue = definition?.department || definition?.dept;
        const model = normalizeText(definition?.model || definition?.name || definition?.Nazwa);
        if (!departmentValue || !model) {
            return {
                sku,
                reason: 'MISSING_PRODUCT_DEFINITION',
                message:
                    'Produkt nie istnieje. Do utworzenia produktu wymagane są nazwa oraz dział.',
            };
        }

        const department = await getDepartment(tx, departmentValue);
        if (!department) {
            return {
                sku,
                reason: 'INVALID_DEPARTMENT',
                department: departmentValue,
                message: `Nie znaleziono działu "${departmentValue}". Podaj slug, nazwę albo skrót działu.`,
            };
        }

        return null;
    }

    async function resolveImportItems(
        tx,
        items,
        productDefinitions = {},
        { createMissingProducts = false } = {},
    ) {
        const normalizedItems = normalizeItems(items);
        const definitions = normalizeProductDefinitions(productDefinitions);
        const productsBySku = await loadProductsBySku(
            tx,
            normalizedItems.map((item) => item.sku),
        );
        const missingProducts = [];
        const ambiguousProducts = [];
        const creatableProducts = [];
        const invalidItems = [];
        const resolvedItems = [];

        for (const item of normalizedItems) {
            if (!item.sku || !item.quantity) {
                invalidItems.push({
                    sku: item.sku,
                    quantity: item.quantity,
                    message: 'Item requires SKU and positive quantity',
                });
                continue;
            }

            const definition = definitions.get(item.sku);
            const existingProducts = productsBySku.get(item.sku) || [];
            const pickedProduct = pickProductForItem(existingProducts, item, definition);

            if (pickedProduct?.ambiguous) {
                ambiguousProducts.push({
                    sku: item.sku,
                    products: pickedProduct.products.map(serializeProduct),
                });
                continue;
            }

            if (pickedProduct) {
                resolvedItems.push({ ...item, product: pickedProduct });
                continue;
            }

            if (!definition) {
                missingProducts.push({ sku: item.sku });
                continue;
            }

            if (!createMissingProducts) {
                const definitionError = await validateNewProductDefinition(
                    tx,
                    item.sku,
                    definition,
                );
                if (definitionError) {
                    invalidItems.push(definitionError);
                    continue;
                }
                creatableProducts.push({
                    sku: item.sku,
                    department: normalizeText(
                        definition.department || definition.dept,
                    ).toLowerCase(),
                    model: normalizeText(definition.model || definition.name || definition.Nazwa),
                });
                continue;
            }

            const result = await createProductFromDefinition(tx, item.sku, definition);
            if (result.error) {
                invalidItems.push(result.error);
                continue;
            }

            resolvedItems.push({ ...item, product: result.product });
        }

        return {
            ambiguousProducts,
            creatableProducts,
            invalidItems,
            missingProducts,
            resolvedItems,
        };
    }

    async function validateItems({ items, productDefinitions } = {}) {
        return db.prisma.$transaction(async (tx) => {
            const result = await resolveImportItems(tx, items, productDefinitions);
            return {
                valid:
                    result.missingProducts.length === 0 &&
                    result.ambiguousProducts.length === 0 &&
                    result.invalidItems.length === 0,
                missingProducts: result.missingProducts,
                ambiguousProducts: result.ambiguousProducts,
                creatableProducts: result.creatableProducts,
                invalidItems: result.invalidItems,
                resolvedItems: result.resolvedItems.map((item) => ({
                    sku: item.sku,
                    quantity: item.quantity,
                    product: serializeProduct(item.product),
                })),
            };
        });
    }

    async function findContractorByName(tx, companyName) {
        const normalizedCompany = normalizeText(companyName);
        if (!normalizedCompany) return null;

        return tx.orderContractor.findFirst({
            where: {
                active: true,
                name: {
                    equals: normalizedCompany,
                    mode: 'insensitive',
                },
            },
            select: {
                id: true,
                name: true,
                street: true,
                buildingNumber: true,
                city: true,
                postalCode: true,
                country: true,
                active: true,
            },
        });
    }

    async function findAnyContractorByName(tx, companyName) {
        const normalizedCompany = normalizeText(companyName);
        if (!normalizedCompany) return null;

        return tx.orderContractor.findFirst({
            where: {
                name: {
                    equals: normalizedCompany,
                    mode: 'insensitive',
                },
            },
            orderBy: [{ active: 'desc' }, { id: 'asc' }],
            select: {
                id: true,
                name: true,
                street: true,
                buildingNumber: true,
                city: true,
                postalCode: true,
                country: true,
                active: true,
            },
        });
    }

    async function resolveOrderContractor(
        tx,
        companyName,
        { createIfMissing = false, contractorData = null } = {},
    ) {
        const displayName = normalizeCompanyDisplayName(companyName);

        if (!displayName) {
            throw serviceError(400, 'Missing company');
        }

        const existingContractor = createIfMissing
            ? await findAnyContractorByName(tx, displayName)
            : await findContractorByName(tx, displayName);

        if (existingContractor) {
            if (createIfMissing && existingContractor.active) {
                throw serviceError(409, 'Firma jest już na liście. Wybierz ją z listy firm.', {
                    company: existingContractor.name,
                });
            }

            if (createIfMissing && !existingContractor.active) {
                return tx.orderContractor.update({
                    where: {
                        id: existingContractor.id,
                    },
                    data: {
                        name: displayName,
                        street: contractorData?.street ?? existingContractor.street,
                        buildingNumber:
                            contractorData?.buildingNumber ?? existingContractor.buildingNumber,
                        city: contractorData?.city ?? existingContractor.city,
                        postalCode: contractorData?.postalCode ?? existingContractor.postalCode,
                        country: contractorData?.country ?? existingContractor.country ?? 'PL',
                        active: true,
                    },
                    select: {
                        id: true,
                        name: true,
                        street: true,
                        buildingNumber: true,
                        city: true,
                        postalCode: true,
                        country: true,
                    },
                });
            }

            return existingContractor;
        }

        if (!createIfMissing) {
            throw serviceError(400, 'Unknown company');
        }

        if (!contractorData?.street) {
            throw serviceError(400, 'Missing contractor street');
        }

        if (!contractorData?.buildingNumber) {
            throw serviceError(400, 'Missing contractor building number');
        }

        if (!contractorData?.city) {
            throw serviceError(400, 'Missing contractor city');
        }

        if (!contractorData?.postalCode) {
            throw serviceError(400, 'Missing contractor postal code');
        }

        if (!contractorData?.country) {
            throw serviceError(400, 'Missing contractor country');
        }

        return tx.orderContractor.create({
            data: {
                name: displayName,
                street: contractorData.street,
                buildingNumber: contractorData.buildingNumber,
                city: contractorData.city,
                postalCode: contractorData.postalCode,
                country: contractorData.country,
                sortOrder: 1000,
                active: true,
            },
            select: {
                id: true,
                name: true,
                street: true,
                buildingNumber: true,
                city: true,
                postalCode: true,
                country: true,
            },
        });
    }

    async function generateOrderNumber(tx, companyName, now = new Date()) {
        const companySlug = normalizeOrderSlug(companyName);
        if (!companySlug) throw serviceError(400, 'Missing company');

        const year = now.getFullYear();
        const month = String(now.getMonth() + 1).padStart(2, '0');
        const day = String(now.getDate()).padStart(2, '0');
        const prefix = `${companySlug}-${year}-${month}-${day}`;

        const existingOrders = await tx.warehouseOrder.findMany({
            where: { orderNumber: { startsWith: `${prefix}-` } },
            select: { orderNumber: true },
        });
        const usedNumbers = new Set(
            existingOrders
                .map((order) => Number.parseInt(order.orderNumber.slice(prefix.length + 1), 10))
                .filter(Number.isFinite),
        );

        let sequence = 1;
        while (usedNumbers.has(sequence)) sequence += 1;
        return `${prefix}-${String(sequence).padStart(3, '0')}`;
    }

    async function createOrder({
        orderNumber,
        company,
        contractor: contractorData,
        createdBy,
        items,
        productDefinitions,
        dateTo,
        createCompanyIfMissing,
        orderType,
    } = {}) {
        const normalizedCompany = normalizeText(company);
        if (!normalizedCompany) throw serviceError(400, 'Missing company');

        if (!Array.isArray(items) || items.length === 0) {
            throw serviceError(400, 'Missing order items');
        }

        const normalizedOrderType = normalizeOrderType(orderType);
        const parsedDateTo =
            normalizedOrderType === WAREHOUSE_ORDER_TYPE.SMALL ? null : parseDate(dateTo);

        const shouldCreateCompany =
            createCompanyIfMissing === true || createCompanyIfMissing === 'true';

        const normalizedContractorData = contractorData
            ? {
                  street: normalizeText(contractorData.street),
                  buildingNumber: normalizeText(contractorData.buildingNumber),
                  city: normalizeText(contractorData.city),
                  postalCode: normalizeText(contractorData.postalCode),
                  country: normalizeText(contractorData.country)?.toUpperCase() || 'PL',
              }
            : null;

        if (shouldCreateCompany) {
            if (!normalizedContractorData?.street) {
                throw serviceError(400, 'Missing contractor street');
            }

            if (!normalizedContractorData?.buildingNumber) {
                throw serviceError(400, 'Missing contractor building number');
            }

            if (!normalizedContractorData?.city) {
                throw serviceError(400, 'Missing contractor city');
            }

            if (!normalizedContractorData?.postalCode) {
                throw serviceError(400, 'Missing contractor postal code');
            }

            if (!/^[A-Z]{2}$/.test(normalizedContractorData.country)) {
                throw serviceError(400, 'Invalid contractor country');
            }
        }

        return db.prisma.$transaction(async (tx) => {
            const contractor = await resolveOrderContractor(tx, normalizedCompany, {
                createIfMissing: shouldCreateCompany,
                contractorData: normalizedContractorData,
            });

            const normalizedOrderNumber =
                normalizeText(orderNumber) || (await generateOrderNumber(tx, contractor.name));

            const duplicate = await tx.warehouseOrder.findUnique({
                where: { orderNumber: normalizedOrderNumber },
                select: { id: true },
            });

            if (duplicate) {
                throw serviceError(409, 'Warehouse order number already exists');
            }

            const result = await resolveImportItems(tx, items, productDefinitions, {
                createMissingProducts: true,
            });

            if (
                result.missingProducts.length > 0 ||
                result.ambiguousProducts.length > 0 ||
                result.invalidItems.length > 0
            ) {
                throw serviceError(400, 'Warehouse order contains unresolved products', {
                    missingProducts: result.missingProducts,
                    ambiguousProducts: result.ambiguousProducts,
                    invalidItems: result.invalidItems,
                });
            }

            const orderStatusId = await workflowStatusesService.resolveStatusId(
                tx,
                STATUS_SCOPE.WAREHOUSE_ORDER,
                WAREHOUSE_ORDER_STATUS.NEW,
            );

            const itemStatusId = await workflowStatusesService.resolveStatusId(
                tx,
                STATUS_SCOPE.WAREHOUSE_ITEM,
                WAREHOUSE_ORDER_ITEM_STATUS.NOT_COLLECTED,
            );

            const order = await tx.warehouseOrder.create({
                data: {
                    orderNumber: normalizedOrderNumber,
                    company: contractor.name,
                    orderType: normalizedOrderType,
                    dateTo: parsedDateTo,
                    createdBy: normalizeText(createdBy) || null,
                    statusId: orderStatusId,
                    items: {
                        create: result.resolvedItems.map((item) => ({
                            productId: item.product.id,
                            quantity: item.quantity,
                            statusId: itemStatusId,
                            sortOrder: item.sortOrder,
                        })),
                    },
                },
                include: {
                    workflowStatus: true,
                    departmentOrders: {
                        include: {
                            department: { select: { slug: true, name: true } },
                            items: { include: { workflowStatus: true } },
                        },
                    },
                    pallets: { include: palletInclude() },
                    packages: {
                        include: packageInclude(),
                        orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
                    },
                    items: {
                        include: {
                            workflowStatus: true,
                            product: {
                                include: {
                                    department: {
                                        select: { slug: true, name: true },
                                    },
                                },
                            },
                            pallet: { select: { id: true, name: true } },
                            package: { select: { id: true, name: true } },
                        },
                        orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
                    },
                },
            });

            return serializeOrder(order, { includeItems: true });
        });
    }

    async function listOrders({ status, archived } = {}) {
        const statusCode = status ? toWarehouseOrderStatusCode(status, null) : null;
        if (status && !statusCode) throw serviceError(400, 'Invalid warehouse order status');
        const archivedOnly = archived === true || archived === '1' || archived === 'true';

        const orders = await db.prisma.warehouseOrder.findMany({
            where: {
                ...(statusCode ? { workflowStatus: { code: statusCode } } : {}),
                archivedAt: archivedOnly ? { not: null } : null,
            },
            include: {
                workflowStatus: true,
                departmentOrders: {
                    where: { isArchived: false },
                    include: {
                        department: { select: { slug: true, name: true } },
                        workflowStatus: true,
                        items: { include: { workflowStatus: true } },
                    },
                },
                pallets: { include: palletInclude() },
                packages: {
                    include: packageInclude(),
                    orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
                },
                items: {
                    select: {
                        id: true,
                        productId: true,
                        quantity: true,
                        workflowStatus: true,
                    },
                },
            },
            orderBy: [{ createdAt: 'desc' }],
        });

        return orders.map((order) => serializeOrder(order));
    }

    async function getOrder(id) {
        const orderId = Number.parseInt(id, 10);
        if (!Number.isFinite(orderId)) throw serviceError(400, 'Invalid warehouse order id');

        const order = await db.prisma.warehouseOrder.findUnique({
            where: { id: orderId },
            include: {
                workflowStatus: true,
                departmentOrders: {
                    where: { isArchived: false },
                    include: {
                        department: { select: { slug: true, name: true } },
                        workflowStatus: true,
                        items: { include: { workflowStatus: true } },
                    },
                    orderBy: [{ id: 'asc' }],
                },
                pallets: {
                    include: palletInclude(),
                    orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
                },
                packages: {
                    include: packageInclude(),
                    orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
                },
                items: {
                    include: {
                        workflowStatus: true,
                        product: {
                            include: { department: { select: { slug: true, name: true } } },
                        },
                        pallet: { select: { id: true, name: true } },
                        package: { select: { id: true, name: true } },
                        departmentOrderItems: {
                            include: {
                                pallet: { select: { id: true, name: true } },
                            },
                        },
                    },
                    orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
                },
            },
        });
        if (!order) throw serviceError(404, 'Warehouse order not found');
        await attachAvailableOrderItems(order.pallets);
        if (isSmallWarehouseOrder(order))
            await attachAvailablePackageItems(order.packages, order.id);

        return serializeOrder(order, { includeItems: true });
    }

    async function getPublicOrder(publicToken) {
        const token = normalizeText(publicToken);
        if (
            !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
                token,
            )
        ) {
            throw serviceError(400, 'Invalid public order token');
        }

        const order = await db.prisma.warehouseOrder.findUnique({
            where: { publicShareToken: token.toLowerCase() },
            include: {
                workflowStatus: true,
                departmentOrders: {
                    where: { isArchived: false },
                    include: {
                        department: { select: { slug: true, name: true } },
                        workflowStatus: true,
                        items: { include: { workflowStatus: true } },
                    },
                    orderBy: [{ id: 'asc' }],
                },
                pallets: {
                    include: palletInclude(),
                    orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
                },
                packages: {
                    include: packageInclude(),
                    orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
                },
                items: {
                    include: {
                        workflowStatus: true,
                        product: {
                            include: { department: { select: { slug: true, name: true } } },
                        },
                        pallet: { select: { id: true, name: true } },
                        package: { select: { id: true, name: true } },
                        departmentOrderItems: {
                            include: {
                                pallet: { select: { id: true, name: true } },
                            },
                        },
                    },
                    orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
                },
            },
        });
        if (!order) throw serviceError(404, 'Warehouse order not found');
        await attachAvailableOrderItems(order.pallets);
        if (isSmallWarehouseOrder(order))
            await attachAvailablePackageItems(order.packages, order.id);

        return serializeContractorOrder(order);
    }

    async function updateItemStatus({ orderId, itemId, status, quantity, errorReason }) {
        const parsedOrderId = Number.parseInt(orderId, 10);
        const parsedItemId = Number.parseInt(itemId, 10);
        const statusCode = toWarehouseOrderItemStatusCode(status, null);
        if (!Number.isFinite(parsedOrderId) || !Number.isFinite(parsedItemId)) {
            throw serviceError(400, 'Invalid warehouse order or item id');
        }
        if (!statusCode) throw serviceError(400, 'Invalid warehouse item status');

        const item = await db.prisma.warehouseOrderItem.findFirst({
            where: { id: parsedItemId, warehouseOrderId: parsedOrderId },
            include: {
                workflowStatus: true,
                pallet: { select: { id: true } },
                warehouseOrder: { select: { orderType: true } },
            },
        });
        if (!item) throw serviceError(404, 'Warehouse order item not found');
        const previousStatus = getStatusCode(item);
        const requestedQuantity = parseQuantity(quantity);
        if (requestedQuantity > item.quantity) {
            throw serviceError(400, 'Partial quantity cannot exceed item quantity', {
                quantity: requestedQuantity,
                availableQuantity: item.quantity,
            });
        }
        if (
            statusCode === WAREHOUSE_ORDER_ITEM_STATUS.COLLECTED &&
            requestedQuantity > 0 &&
            requestedQuantity < item.quantity &&
            previousStatus !== WAREHOUSE_ORDER_ITEM_STATUS.NOT_COLLECTED
        ) {
            throw serviceError(409, 'Partial collection is available only for not collected items');
        }

        const statusId = await workflowStatusesService.resolveStatusId(
            db.prisma,
            STATUS_SCOPE.WAREHOUSE_ITEM,
            statusCode,
        );

        const updatedItem = await db.prisma.$transaction(async (tx) => {
            const smallOrder = isSmallWarehouseOrder(item.warehouseOrder);
            const pallet =
                statusCode === WAREHOUSE_ORDER_ITEM_STATUS.COLLECTED &&
                !item.palletId &&
                !smallOrder
                    ? await ensureDefaultWarehousePallet(tx, parsedOrderId)
                    : null;
            const pkg =
                statusCode === WAREHOUSE_ORDER_ITEM_STATUS.COLLECTED &&
                !item.packageId &&
                smallOrder
                    ? await ensureDefaultWarehousePackage(tx, parsedOrderId)
                    : null;
            const targetPalletId = pallet?.id || item.palletId || null;
            const targetPackageId = pkg?.id || item.packageId || null;
            const mergeTarget = [
                WAREHOUSE_ORDER_ITEM_STATUS.COLLECTED,
                WAREHOUSE_ORDER_ITEM_STATUS.NOT_COLLECTED,
            ].includes(statusCode)
                ? await tx.warehouseOrderItem.findFirst({
                      where: {
                          warehouseOrderId: parsedOrderId,
                          productId: item.productId,
                          statusId,
                          palletId:
                              statusCode === WAREHOUSE_ORDER_ITEM_STATUS.COLLECTED
                                  ? targetPalletId
                                  : null,
                          packageId:
                              statusCode === WAREHOUSE_ORDER_ITEM_STATUS.COLLECTED
                                  ? targetPackageId
                                  : null,
                          id: { not: item.id },
                      },
                      orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
                  })
                : null;

            if (
                statusCode === WAREHOUSE_ORDER_ITEM_STATUS.COLLECTED &&
                requestedQuantity > 0 &&
                requestedQuantity < item.quantity
            ) {
                const remainingQuantity = item.quantity - requestedQuantity;

                if (mergeTarget) {
                    await tx.warehouseOrderItem.update({
                        where: { id: mergeTarget.id },
                        data: { quantity: mergeTarget.quantity + requestedQuantity },
                    });
                } else {
                    await tx.warehouseOrderItem.create({
                        data: {
                            warehouseOrderId: parsedOrderId,
                            productId: item.productId,
                            palletId: targetPalletId,
                            packageId: targetPackageId,
                            statusId,
                            quantity: requestedQuantity,
                            sortOrder: item.sortOrder,
                        },
                    });
                }

                const notCollectedStatusId = await workflowStatusesService.resolveStatusId(
                    tx,
                    STATUS_SCOPE.WAREHOUSE_ITEM,
                    WAREHOUSE_ORDER_ITEM_STATUS.NOT_COLLECTED,
                );

                return tx.warehouseOrderItem.update({
                    where: { id: parsedItemId },
                    data: {
                        quantity: remainingQuantity,
                        statusId: notCollectedStatusId,
                        palletId: null,
                        packageId: null,
                    },
                    include: warehouseErrorItemInclude(),
                });
            }

            if (
                mergeTarget &&
                [
                    WAREHOUSE_ORDER_ITEM_STATUS.COLLECTED,
                    WAREHOUSE_ORDER_ITEM_STATUS.NOT_COLLECTED,
                ].includes(previousStatus) &&
                previousStatus !== statusCode
            ) {
                const updatedMergeTarget = await tx.warehouseOrderItem.update({
                    where: { id: mergeTarget.id },
                    data: { quantity: mergeTarget.quantity + item.quantity },
                    include: warehouseErrorItemInclude(),
                });
                await tx.warehouseOrderItem.delete({ where: { id: parsedItemId } });
                return updatedMergeTarget;
            }

            return tx.warehouseOrderItem.update({
                where: { id: parsedItemId },
                data: {
                    statusId,
                    ...(pallet ? { palletId: pallet.id } : {}),
                    ...(pkg ? { packageId: pkg.id } : {}),
                    ...(statusCode === WAREHOUSE_ORDER_ITEM_STATUS.NOT_COLLECTED
                        ? { palletId: null, packageId: null }
                        : {}),
                    ...(statusCode === WAREHOUSE_ORDER_ITEM_STATUS.ERROR
                        ? { errorReason: normalizeText(errorReason) || item.errorReason }
                        : {}),
                },
                include: warehouseErrorItemInclude(),
            });
        });
        if (
            statusCode === WAREHOUSE_ORDER_ITEM_STATUS.ERROR &&
            previousStatus !== WAREHOUSE_ORDER_ITEM_STATUS.ERROR
        ) {
            notifyWarehouseItemError(updatedItem);
        }

        return serializeItem(updatedItem);
    }

    async function updateWarehouseItemStatusAndMerge(
        tx,
        item,
        { statusId, statusCode, palletId = null, packageId = null, data = {}, include },
    ) {
        const nextPalletId =
            statusCode === WAREHOUSE_ORDER_ITEM_STATUS.COLLECTED ? palletId : null;
        const nextPackageId =
            statusCode === WAREHOUSE_ORDER_ITEM_STATUS.COLLECTED ? packageId : null;
        const mergeTarget = await tx.warehouseOrderItem.findFirst({
            where: {
                warehouseOrderId: item.warehouseOrderId,
                productId: item.productId,
                statusId,
                palletId: nextPalletId,
                packageId: nextPackageId,
                id: { not: item.id },
            },
            orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
        });

        if (mergeTarget) {
            const updatedMergeTarget = await tx.warehouseOrderItem.update({
                where: { id: mergeTarget.id },
                data: {
                    quantity: mergeTarget.quantity + item.quantity,
                    ...data,
                },
                include,
            });
            await tx.warehouseOrderItem.delete({ where: { id: item.id } });
            return updatedMergeTarget;
        }

        return tx.warehouseOrderItem.update({
            where: { id: item.id },
            data: {
                statusId,
                palletId: nextPalletId,
                packageId: nextPackageId,
                ...data,
            },
            include,
        });
    }

    async function updateOrderStatus({ orderId, status, sourceClientId = null }) {
        const parsedOrderId = Number.parseInt(orderId, 10);
        const statusCode = toWarehouseOrderStatusCode(status, null);
        if (!Number.isFinite(parsedOrderId)) throw serviceError(400, 'Invalid warehouse order id');
        if (!statusCode) throw serviceError(400, 'Invalid warehouse order status');

        const existingOrder = await db.prisma.warehouseOrder.findUnique({
            where: { id: parsedOrderId },
            include: { workflowStatus: true },
        });

        if (!existingOrder) {
            throw serviceError(404, 'Warehouse order not found');
        }

        const previousStatus = getStatusCode(existingOrder);

        if (
            isSmallWarehouseOrder(existingOrder) &&
            isWarehouseOrderStatusMovingBackward(previousStatus, statusCode)
        ) {
            throw serviceError(409, 'Small warehouse order status cannot be moved backward', {
                code: 'SMALL_ORDER_STATUS_CANNOT_MOVE_BACKWARD',
                warehouseOrderId: parsedOrderId,
                previousStatus,
                requestedStatus: statusCode,
            });
        }

        if (statusCode === WAREHOUSE_ORDER_STATUS.IN_PRODUCTION_SHORTAGES) {
            if (!distributionService)
                throw serviceError(500, 'Distribution service is not configured');
            return distributionService.distribute(parsedOrderId, { sourceClientId });
        }

        if (
            existingOrder.noPallets &&
            previousStatus === WAREHOUSE_ORDER_STATUS.IN_PRODUCTION_SHORTAGES &&
            statusCode === WAREHOUSE_ORDER_STATUS.WAITING_FOR_TRANSPORT
        ) {
            throw serviceError(409, 'No-pallets warehouse order requires manual pallet weights', {
                code: 'NO_PALLETS_WEIGHTS_REQUIRED',
                warehouseOrderId: parsedOrderId,
            });
        }

        const statusId = await workflowStatusesService.resolveStatusId(
            db.prisma,
            STATUS_SCOPE.WAREHOUSE_ORDER,
            statusCode,
        );

        const order = await db.prisma.$transaction(async (tx) => {
            const terminalShortageStatusIds =
                statusCode === WAREHOUSE_ORDER_STATUS.SHIPPED
                    ? await getTerminalShortageStatusIds(tx)
                    : [];
            const activeShortages =
                statusCode === WAREHOUSE_ORDER_STATUS.SHIPPED
                    ? await tx.brakiShortage.findMany({
                          where: activeWarehouseShortageWhere(
                              parsedOrderId,
                              terminalShortageStatusIds,
                          ),
                          select: { id: true },
                      })
                    : [];
            const activeShortageIds = activeShortages.map((shortage) => shortage.id);
            const archivedAt =
                statusCode === WAREHOUSE_ORDER_STATUS.SHIPPED
                    ? existingOrder.archivedAt || new Date()
                    : existingOrder.archivedAt;

            const updatedOrder = await tx.warehouseOrder.update({
                where: { id: parsedOrderId },
                data: {
                    statusId,
                    readyAt:
                        statusCode === WAREHOUSE_ORDER_STATUS.WAITING_FOR_TRANSPORT
                            ? existingOrder.readyAt || new Date()
                            : existingOrder.readyAt,
                    archivedAt,
                },
                include: {
                    workflowStatus: true,
                    departmentOrders: {
                        where: { isArchived: false },
                        include: {
                            department: { select: { slug: true, name: true } },
                            workflowStatus: true,
                            items: { include: { workflowStatus: true } },
                        },
                        orderBy: [{ id: 'asc' }],
                    },
                    pallets: {
                        include: palletInclude(),
                        orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
                    },
                    items: {
                        include: {
                            workflowStatus: true,
                            product: {
                                include: { department: { select: { slug: true, name: true } } },
                            },
                            pallet: { select: { id: true, name: true } },
                        },
                        orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
                    },
                },
            });

            if (statusCode === WAREHOUSE_ORDER_STATUS.SHIPPED) {
                await tx.order.updateMany({
                    where: { sourceWarehouseOrderId: parsedOrderId },
                    data: { isArchived: true },
                });

                await tx.brakiShortage.updateMany({
                    where: {
                        id: { in: activeShortageIds },
                    },
                    data: {
                        isArchived: true,
                        archivedAt,
                    },
                });
            }

            const archivedShortages =
                statusCode === WAREHOUSE_ORDER_STATUS.SHIPPED
                    ? await tx.brakiShortage.findMany({
                          where: { id: { in: activeShortageIds } },
                          include: {
                              department: { select: { slug: true } },
                              workflowStatus: true,
                              sourceWarehouseOrder: { select: { orderNumber: true } },
                          },
                      })
                    : [];

            return { order: updatedOrder, archivedShortages };
        });
        broadcastWarehouseOrderStatusChange(order.order, previousStatus, sourceClientId);
        if (
            statusCode === WAREHOUSE_ORDER_STATUS.SHIPPED &&
            activeDepartmentOrders(order.order).length
        ) {
            broadcastDepartmentOrdersArchiveState(order.order, 'department_order_archived');
        }
        broadcastShortagesArchiveState(order.archivedShortages, 'order_archived', sourceClientId);

        return serializeOrder(order.order, { includeItems: true });
    }

    async function archiveOrder({ orderId, sourceClientId = null }) {
        const parsedOrderId = Number.parseInt(orderId, 10);
        if (!Number.isFinite(parsedOrderId)) throw serviceError(400, 'Invalid warehouse order id');

        const shippedStatusId = await workflowStatusesService.resolveStatusId(
            db.prisma,
            STATUS_SCOPE.WAREHOUSE_ORDER,
            WAREHOUSE_ORDER_STATUS.SHIPPED,
        );

        const result = await db.prisma.$transaction(async (tx) => {
            const existingOrder = await tx.warehouseOrder.findUnique({
                where: { id: parsedOrderId },
                include: { workflowStatus: true },
            });
            if (!existingOrder) throw serviceError(404, 'Warehouse order not found');

            const previousStatus = getStatusCode(existingOrder);
            const archivedAt = existingOrder.archivedAt || new Date();
            const terminalShortageStatusIds = await getTerminalShortageStatusIds(tx);
            const activeShortages = await tx.brakiShortage.findMany({
                where: activeWarehouseShortageWhere(parsedOrderId, terminalShortageStatusIds),
                select: { id: true },
            });
            const activeShortageIds = activeShortages.map((shortage) => shortage.id);

            const updatedOrder = await tx.warehouseOrder.update({
                where: { id: parsedOrderId },
                data: {
                    statusId: shippedStatusId,
                    archivedAt,
                },
                include: {
                    workflowStatus: true,
                    departmentOrders: {
                        where: { isArchived: false },
                        include: {
                            department: { select: { slug: true, name: true } },
                            workflowStatus: true,
                            items: { include: { workflowStatus: true } },
                        },
                        orderBy: [{ id: 'asc' }],
                    },
                    pallets: {
                        include: palletInclude(),
                        orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
                    },
                    items: {
                        include: {
                            workflowStatus: true,
                            product: {
                                include: {
                                    department: {
                                        select: { slug: true, name: true },
                                    },
                                },
                            },
                            pallet: { select: { id: true, name: true } },
                        },
                        orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
                    },
                },
            });

            await tx.order.updateMany({
                where: { sourceWarehouseOrderId: parsedOrderId },
                data: { isArchived: true },
            });

            await tx.brakiShortage.updateMany({
                where: { id: { in: activeShortageIds } },
                data: {
                    isArchived: true,
                    archivedAt,
                },
            });

            const archivedShortages = await tx.brakiShortage.findMany({
                where: { id: { in: activeShortageIds } },
                include: {
                    department: { select: { slug: true } },
                    workflowStatus: true,
                    sourceWarehouseOrder: { select: { orderNumber: true } },
                },
            });

            return { archivedOrder: updatedOrder, previousStatus, archivedShortages };
        });

        broadcastWarehouseOrderStatusChange(
            result.archivedOrder,
            result.previousStatus,
            sourceClientId,
        );
        broadcastDepartmentOrdersArchiveState(result.archivedOrder, 'department_order_archived');
        broadcastShortagesArchiveState(result.archivedShortages, 'order_archived', sourceClientId);
        return serializeOrder(result.archivedOrder, { includeItems: true });
    }

    async function restoreOrder({ orderId, sourceClientId = null }) {
        const parsedOrderId = Number.parseInt(orderId, 10);
        if (!Number.isFinite(parsedOrderId)) throw serviceError(400, 'Invalid warehouse order id');

        const existingOrder = await db.prisma.warehouseOrder.findUnique({
            where: { id: parsedOrderId },
            select: { id: true, archivedAt: true },
        });
        if (!existingOrder) throw serviceError(404, 'Warehouse order not found');

        const result = await db.prisma.$transaction(async (tx) => {
            const terminalShortageStatusIds = await getTerminalShortageStatusIds(tx);
            const restorableShortages = existingOrder.archivedAt
                ? await tx.brakiShortage.findMany({
                      where: restoreWarehouseShortageWhere(
                          parsedOrderId,
                          existingOrder.archivedAt,
                          terminalShortageStatusIds,
                      ),
                      select: { id: true },
                  })
                : [];
            const restorableShortageIds = restorableShortages.map((shortage) => shortage.id);

            const restoredOrder = await tx.warehouseOrder.update({
                where: { id: parsedOrderId },
                data: {
                    archivedAt: null,
                },
                include: {
                    workflowStatus: true,
                    departmentOrders: {
                        where: { isArchived: false },
                        include: {
                            department: { select: { slug: true, name: true } },
                            workflowStatus: true,
                            items: { include: { workflowStatus: true } },
                        },
                        orderBy: [{ id: 'asc' }],
                    },
                    pallets: {
                        include: palletInclude(),
                        orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
                    },
                    items: {
                        include: {
                            workflowStatus: true,
                            product: {
                                include: { department: { select: { slug: true, name: true } } },
                            },
                        },
                        orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
                    },
                },
            });

            await tx.order.updateMany({
                where: { sourceWarehouseOrderId: parsedOrderId },
                data: { isArchived: false },
            });

            await tx.brakiShortage.updateMany({
                where: { id: { in: restorableShortageIds } },
                data: {
                    isArchived: false,
                    archivedAt: null,
                },
            });

            const restoredShortages = await tx.brakiShortage.findMany({
                where: { id: { in: restorableShortageIds } },
                include: {
                    department: { select: { slug: true } },
                    workflowStatus: true,
                    sourceWarehouseOrder: { select: { orderNumber: true } },
                },
            });

            return { restoredOrder, restoredShortages };
        });

        broadcastDepartmentOrdersArchiveState(result.restoredOrder, 'department_order_restored');
        broadcastShortagesArchiveState(result.restoredShortages, 'order_restored', sourceClientId);

        return serializeOrder(result.restoredOrder, { includeItems: true });
    }

    function normalizePalletInput(input = {}) {
        const weight =
            input.weight === '' || input.weight === null || input.weight === undefined
                ? null
                : Number(input.weight);
        const extraWeight =
            input.extraWeight === '' ||
            input.extraWeight === null ||
            input.extraWeight === undefined
                ? null
                : Number(input.extraWeight);
        const manualWeightKg = parseOptionalNumber(
            input.manualWeightKg ?? input.manualWeight ?? input.weightKg,
        );
        if (weight !== null && !Number.isFinite(weight))
            throw serviceError(400, 'Invalid pallet weight');
        if (extraWeight !== null && !Number.isFinite(extraWeight))
            throw serviceError(400, 'Invalid extra weight');
        if (manualWeightKg !== null && !Number.isFinite(manualWeightKg))
            throw serviceError(400, 'Invalid manual pallet weight');
        return {
            name: normalizeText(input.name) || null,
            type: normalizeText(input.type) || null,
            weight,
            extraWeight,
            manualWeightKg,
            status: getPalletStatusInput(input) || PALLET_STATUS.IN_PROGRESS,
            ready: palletReadyFromStatus(getPalletStatusInput(input) || PALLET_STATUS.IN_PROGRESS),
        };
    }

    function nextPalletName(existingPallets, prefix) {
        const used = new Set(
            toArray(existingPallets)
                .map((pallet) =>
                    String(pallet.name || '')
                        .trim()
                        .toUpperCase(),
                )
                .filter(Boolean),
        );
        let number = 1;
        while (used.has(`${prefix}${String(number).padStart(2, '0')}`)) number += 1;
        return `${prefix}${String(number).padStart(2, '0')}`;
    }

    async function getWarehouseOrderOrThrow(tx, orderId) {
        const parsedOrderId = Number.parseInt(orderId, 10);
        if (!Number.isFinite(parsedOrderId)) throw serviceError(400, 'Invalid warehouse order id');
        const order = await tx.warehouseOrder.findUnique({
            where: { id: parsedOrderId },
            select: { id: true, noPallets: true, orderType: true },
        });
        if (!order) throw serviceError(404, 'Warehouse order not found');
        if (isSmallWarehouseOrder(order)) {
            throw serviceError(
                409,
                'Palety są dostępne tylko dla normalnych zamówień magazynowych',
            );
        }
        return order;
    }

    function sourceBroadcastOptions(sourceClientId) {
        return sourceClientId ? { excludeClientId: sourceClientId } : {};
    }

    function withSourceClient(payload, sourceClientId) {
        return sourceClientId ? { ...payload, sourceClientId } : payload;
    }

    function broadcastPalletChange(orderId, payload, sourceClientId = null) {
        if (!ordersBroadcast) return;
        const sourcedPayload = withSourceClient(payload, sourceClientId);
        const options = sourceBroadcastOptions(sourceClientId);
        ordersBroadcast.broadcastViewUpdate('warehouse-menu', 'all', sourcedPayload, options);
        ordersBroadcast.broadcastViewUpdate(
            'warehouse-order-detail',
            String(orderId),
            sourcedPayload,
            options,
        );
        ordersBroadcast.broadcastViewUpdate(
            'warehouse-pallets',
            String(orderId),
            sourcedPayload,
            options,
        );
        ordersBroadcast.broadcastViewUpdate(
            'warehouse-packages',
            String(orderId),
            sourcedPayload,
            options,
        );
    }

    function broadcastAutoReadyDepartmentOrders(orders, sourceClientId = null) {
        toArray(orders).forEach((order) => {
            const department = order.department?.slug || null;
            const payload = {
                type: 'department_order_ready',
                department,
                departmentName: order.department?.name || department,
                orderId: order.legacyId || order.id,
                warehouseOrderId: order.sourceWarehouseOrderId || null,
                status: order.status,
                ready: true,
                auto: true,
                reason: 'all_department_pallets_delivered',
            };
            const sourcedPayload = withSourceClient(payload, sourceClientId);
            const options = sourceBroadcastOptions(sourceClientId);
            if (department)
                ordersBroadcast?.broadcastDepartmentMenuUpdate(department, sourcedPayload);
            ordersBroadcast?.broadcastViewUpdate('warehouse-menu', 'all', sourcedPayload, options);
            if (order.sourceWarehouseOrderId) {
                ordersBroadcast?.broadcastViewUpdate(
                    'warehouse-order-detail',
                    String(order.sourceWarehouseOrderId),
                    sourcedPayload,
                    options,
                );
                ordersBroadcast?.broadcastViewUpdate(
                    'warehouse-pallets',
                    String(order.sourceWarehouseOrderId),
                    sourcedPayload,
                    options,
                );
            }
        });
    }

    function itemConflict(item, timestamp) {
        const clientTimestamp = Number(timestamp);
        const serverTimestamp = item?.updatedAt?.getTime?.() || null;
        if (!Number.isFinite(clientTimestamp) || !serverTimestamp) return null;
        if (serverTimestamp <= clientTimestamp) return null;
        return serviceError(
            409,
            'Konflikt danych pozycji. Odśwież zamówienie i spróbuj ponownie.',
            {
                error: 'conflict',
                serverValue: item.pallet?.name || '',
                serverTimestamp,
            },
        );
    }

    function itemDepartmentLabel(item) {
        return item?.order?.department?.name || item?.order?.department?.slug || 'dział';
    }

    function blockedItemsDetails(items) {
        const departments = new Map();
        toArray(items).forEach((item) => {
            const key = item.orderId || 'unknown';
            const current = departments.get(key) || {
                orderId: item.orderId,
                orderNumber: item.order?.legacyId || item.orderId,
                department: item.order?.department?.slug || null,
                departmentName: itemDepartmentLabel(item),
                itemCount: 0,
                quantity: 0,
            };
            current.itemCount += 1;
            current.quantity += item.quantity || 0;
            departments.set(key, current);
        });
        return [...departments.values()];
    }

    function broadcastPalletItemFieldChange({
        warehouseOrderId,
        item,
        palletName,
        serverTimestamp,
        sourceClientId = null,
    }) {
        if (!ordersBroadcast || !item?.order) return;
        const tab = item.order.legacyId || String(item.orderId);
        const department = item.order.department?.slug || 'progi';
        const payload = {
            type: 'order_data_changed',
            tab,
            orderId: item.id,
            field: 'Paleta',
            value: palletName || '',
            modifiedBy: 'magazyn',
            serverTimestamp,
            warehouseOrderId,
            department,
            ...(sourceClientId ? { sourceClientId } : {}),
        };
        const options = sourceBroadcastOptions(sourceClientId);
        ordersBroadcast.broadcastMessage(payload, options);
        ordersBroadcast.broadcastViewUpdate('warehouse-menu', 'all', payload, options);
        ordersBroadcast.broadcastViewUpdate(
            'warehouse-order-detail',
            String(warehouseOrderId),
            payload,
            options,
        );
        ordersBroadcast.broadcastViewUpdate(
            'warehouse-pallets',
            String(warehouseOrderId),
            payload,
            options,
        );
    }

    function toDepartmentPalletPayload(pallet) {
        return {
            id: pallet.id,
            name: pallet.name,
            type: pallet.type || 'EuPaleta',
            weight: pallet.weight || 0,
            extraWeight: pallet.extraWeight || 0,
            manualWeightKg: pallet.manualWeightKg || null,
            status: getStatusCode(pallet) || PALLET_STATUS.IN_PROGRESS,
            statusLabel: getStatusLabel(pallet) || '',
            statusColor: pallet.workflowStatus?.color || '',
            locked: isPalletLocked(pallet),
            ready: palletReadyFromStatus(getStatusCode(pallet)),
            finishedAt: pallet.finishedAt || null,
            readyForTransportAt: pallet.readyForTransportAt || null,
            pickedUpAt: pallet.pickedUpAt || null,
            deliveredAt: pallet.deliveredAt || null,
            pickedUpById: pallet.pickedUpById || null,
            deliveredById: pallet.deliveredById || null,
            pickedUpBy: pallet.pickedUpBy?.username || null,
            deliveredBy: pallet.deliveredBy?.username || null,
            ownerDepartmentId: pallet.ownerDepartmentId || null,
            warehouseOrderId: pallet.warehouseOrderId || null,
        };
    }

    async function loadDepartmentOrderPalletPayload(orderId) {
        const departmentOrder = await db.prisma.order.findUnique({
            where: { id: orderId },
            select: {
                id: true,
                legacyId: true,
                departmentId: true,
                sourceWarehouseOrderId: true,
            },
        });
        if (!departmentOrder) return null;
        const filters = [{ assignments: { some: { orderId: departmentOrder.id } } }];
        if (departmentOrder.sourceWarehouseOrderId) {
            filters.push({
                warehouseOrderId: departmentOrder.sourceWarehouseOrderId,
                ownerDepartmentId: departmentOrder.departmentId,
            });
        }
        const pallets = await db.prisma.pallet.findMany({
            where: { OR: filters },
            include: { workflowStatus: true },
            orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
        });
        const uniquePallets = [...new Map(pallets.map((pallet) => [pallet.id, pallet])).values()];
        return {
            tab: departmentOrder.legacyId || String(departmentOrder.id),
            pallets: uniquePallets.map(toDepartmentPalletPayload),
        };
    }

    async function broadcastDepartmentPalletList(orderIds) {
        if (!ordersBroadcast) return;
        const uniqueOrderIds = [...new Set(toArray(orderIds).filter(Boolean))];
        await Promise.all(
            uniqueOrderIds.map(async (departmentOrderId) => {
                const payload = await loadDepartmentOrderPalletPayload(departmentOrderId);
                if (!payload) return;
                ordersBroadcast.broadcastMessage({
                    tab: payload.tab,
                    pallets: payload.pallets,
                });
            }),
        );
    }

    async function listPallets(orderId) {
        const order = await getWarehouseOrderOrThrow(db.prisma, orderId);
        const pallets = await db.prisma.pallet.findMany({
            where: { warehouseOrderId: order.id },
            include: palletInclude(),
            orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
        });
        await attachAvailableOrderItems(pallets);
        return pallets.map(serializePallet);
    }

    async function createPallet({ orderId, data, sourceClientId = null }) {
        const order = await getWarehouseOrderOrThrow(db.prisma, orderId);
        const palletData = normalizePalletInput(data);
        const existingPallets = await db.prisma.pallet.findMany({
            where: { warehouseOrderId: order.id },
            select: { name: true },
        });
        palletData.name = nextPalletName(existingPallets, 'M');
        const duplicate = await db.prisma.pallet.findFirst({
            where: {
                warehouseOrderId: order.id,
                name: palletData.name,
            },
            select: { id: true },
        });
        if (duplicate)
            throw serviceError(409, 'Pallet with this name already exists in this master order');
        if (order.noPallets && palletData.manualWeightKg === null) {
            throw serviceError(400, 'Missing manual pallet weight');
        }
        const statusId = await resolvePalletStatusId(db.prisma, palletData.status);
        const isReady = palletReadyFromStatus(palletData.status);
        delete palletData.status;

        const pallet = await db.prisma.pallet.create({
            data: {
                warehouseOrderId: order.id,
                ownerDepartmentId: null,
                ...palletData,
                statusId,
                ready: isReady,
                readyForTransportAt: isReady ? new Date() : null,
                finishedAt: isReady ? new Date() : null,
                ...(order.noPallets
                    ? {
                          type: null,
                          weight: null,
                          extraWeight: null,
                          manualWeightKg: palletData.manualWeightKg,
                          metadata: { noPalletsEmptyPallet: true },
                      }
                    : {}),
            },
            include: palletInclude(),
        });
        await attachAvailableOrderItems(pallet);

        broadcastPalletChange(
            order.id,
            {
                type: 'warehouse_pallet_created',
                warehouseOrderId: order.id,
                palletName: pallet.name,
            },
            sourceClientId,
        );
        return serializePallet(pallet);
    }

    async function deletePallet({ orderId, palletId, sourceClientId = null }) {
        const order = await getWarehouseOrderOrThrow(db.prisma, orderId);
        const parsedPalletId = Number.parseInt(palletId, 10);
        if (!Number.isFinite(parsedPalletId)) throw serviceError(400, 'Invalid pallet id');

        const pallet = await db.prisma.pallet.findFirst({
            where: {
                id: parsedPalletId,
                warehouseOrderId: order.id,
            },
            include: {
                assignments: { select: { orderId: true } },
                workflowStatus: true,
                warehouseItems: {
                    include: {
                        product: {
                            include: {
                                department: { select: { slug: true, name: true } },
                            },
                        },
                    },
                },
                items: {
                    include: {
                        order: { include: { department: { select: { slug: true, name: true } } } },
                    },
                },
            },
        });
        if (!pallet) throw serviceError(404, 'Pallet not found');
        if (isPalletLocked(pallet)) {
            throw serviceError(409, `Paleta ${pallet.name} jest zablokowana przez status.`);
        }
        if (pallet.items.length > 0 || pallet.warehouseItems.length > 0) {
            throw serviceError(
                409,
                `Nie można usunąć palety ${pallet.name}, bo znajdują się na niej pozycje.`,
                {
                    palletId: pallet.id,
                    palletName: pallet.name,
                    departments: blockedItemsDetails(pallet.items),
                },
            );
        }

        const assignedOrderIds = pallet.assignments.map((assignment) => assignment.orderId);
        await db.prisma.pallet.delete({ where: { id: pallet.id } });

        broadcastPalletChange(
            order.id,
            {
                type: 'warehouse_pallet_deleted',
                warehouseOrderId: order.id,
                palletId: parsedPalletId,
            },
            sourceClientId,
        );
        await broadcastDepartmentPalletList(assignedOrderIds);
        return { success: true };
    }

    async function updatePallet({ orderId, palletId, data, sourceClientId = null }) {
        const order = await getWarehouseOrderOrThrow(db.prisma, orderId);
        const parsedPalletId = Number.parseInt(palletId, 10);
        if (!Number.isFinite(parsedPalletId)) throw serviceError(400, 'Invalid pallet id');
        const shouldNotifyDrivers =
            data.notifyDrivers !== false && data.suppressDriverBroadcast !== true;
        const existing = await db.prisma.pallet.findFirst({
            where: {
                id: parsedPalletId,
                warehouseOrderId: order.id,
            },
            include: { workflowStatus: true },
        });
        if (!existing) throw serviceError(404, 'Pallet not found');

        const statusInput = getPalletStatusInput(data);
        const updateData = stripUndefined({
            type: data.type === undefined ? undefined : normalizeText(data.type) || null,
            weight:
                data.weight === undefined || data.weight === '' || data.weight === null
                    ? undefined
                    : Number(data.weight),
            extraWeight:
                data.extraWeight === undefined ||
                data.extraWeight === '' ||
                data.extraWeight === null
                    ? undefined
                    : Number(data.extraWeight),
            manualWeightKg:
                data.manualWeightKg === undefined &&
                data.manualWeight === undefined &&
                data.weightKg === undefined
                    ? undefined
                    : parseOptionalNumber(
                          data.manualWeightKg ?? data.manualWeight ?? data.weightKg,
                      ),
            statusId:
                statusInput === undefined
                    ? undefined
                    : await resolvePalletStatusId(db.prisma, statusInput),
            ready: statusInput === undefined ? undefined : palletReadyFromStatus(statusInput),
            finishedAt:
                statusInput === undefined
                    ? undefined
                    : palletReadyFromStatus(statusInput)
                      ? existing.finishedAt || new Date()
                      : null,
            readyForTransportAt:
                statusInput === undefined
                    ? undefined
                    : palletReadyFromStatus(statusInput)
                      ? existing.readyForTransportAt || new Date()
                      : null,
            pickedUpAt:
                statusInput === undefined
                    ? undefined
                    : statusInput === PALLET_STATUS.IN_PROGRESS
                      ? null
                      : statusInput === PALLET_STATUS.PICKED_UP_BY_DRIVER
                        ? existing.pickedUpAt || new Date()
                        : existing.pickedUpAt,
            deliveredAt:
                statusInput === undefined
                    ? undefined
                    : statusInput === PALLET_STATUS.IN_PROGRESS
                      ? null
                      : statusInput === PALLET_STATUS.DELIVERED_BY_DRIVER
                        ? existing.deliveredAt || new Date()
                        : existing.deliveredAt,
        });
        if (updateData.weight !== undefined && !Number.isFinite(updateData.weight)) {
            throw serviceError(400, 'Invalid pallet weight');
        }
        if (updateData.extraWeight !== undefined && !Number.isFinite(updateData.extraWeight)) {
            throw serviceError(400, 'Invalid extra weight');
        }
        if (
            updateData.manualWeightKg !== undefined &&
            updateData.manualWeightKg !== null &&
            !Number.isFinite(updateData.manualWeightKg)
        ) {
            throw serviceError(400, 'Invalid manual pallet weight');
        }
        if (order.noPallets) {
            updateData.type = undefined;
            updateData.weight = undefined;
            updateData.extraWeight = undefined;
        }

        const pallet = await db.prisma.pallet.update({
            where: { id: existing.id },
            data: updateData,
            include: palletInclude(),
        });
        await attachAvailableOrderItems(pallet);
        if (
            updateData.statusId !== undefined &&
            getStatusCode(existing) !== getStatusCode(pallet)
        ) {
            const autoReadyOrders =
                getStatusCode(pallet) === PALLET_STATUS.DELIVERED_BY_DRIVER
                    ? await syncDepartmentOrderReadinessFromWarehousePallet(pallet)
                    : [];
            broadcastPalletChange(
                order.id,
                {
                    type: 'warehouse_pallet_status_changed',
                    warehouseOrderId: order.id,
                    palletName: pallet.name,
                    status: getStatusCode(pallet),
                    statusLabel: getStatusLabel(pallet),
                    ready: palletReadyFromStatus(getStatusCode(pallet)),
                },
                sourceClientId,
            );
            if (
                shouldNotifyDrivers &&
                getStatusCode(pallet) === PALLET_STATUS.WAITING_FOR_DRIVER_PICKUP
            ) {
                warehouseBroadcast?.broadcastDriverUpdate?.({
                    type: 'driver_new_job',
                    warehouseOrderId: order.id,
                    palletId: pallet.id,
                    palletName: pallet.name,
                    pallet: serializePallet(pallet),
                });
            }
            broadcastAutoReadyDepartmentOrders(autoReadyOrders, sourceClientId);
        }
        if (
            updateData.type !== undefined &&
            String(existing.type || '') !== String(pallet.type || '')
        ) {
            broadcastPalletChange(
                order.id,
                {
                    type: 'warehouse_pallet_type_changed',
                    warehouseOrderId: order.id,
                    palletName: pallet.name,
                    palletType: pallet.type || '',
                },
                sourceClientId,
            );
        }
        if (
            updateData.extraWeight !== undefined ||
            updateData.weight !== undefined ||
            updateData.manualWeightKg !== undefined
        ) {
            broadcastPalletChange(
                order.id,
                {
                    type: 'warehouse_pallet_data_changed',
                    warehouseOrderId: order.id,
                    palletName: pallet.name,
                },
                sourceClientId,
            );
        }
        await broadcastDepartmentPalletList(
            pallet.assignments.map((assignment) => assignment.orderId),
        );
        return serializePallet(pallet);
    }

    function normalizeNoPalletWeights(palletsInput) {
        const weights = toArray(palletsInput).map((entry) =>
            parseOptionalNumber(
                entry?.manualWeightKg ?? entry?.manualWeight ?? entry?.weightKg ?? entry?.weight,
            ),
        );
        if (!weights.length) throw serviceError(400, 'Missing pallet weights');
        const invalid = weights.find(
            (weight) => weight === null || !Number.isFinite(weight) || weight < 0,
        );
        if (invalid !== undefined) throw serviceError(400, 'Invalid pallet weight');
        return weights;
    }

    function normalizeNamedTransportWeights(weightsInput) {
        const weights = toArray(weightsInput).map((entry) => {
            const palletName = normalizeText(
                entry?.palletName ?? entry?.pallet_name ?? entry?.name ?? entry?.paleta,
            );
            const manualWeightKg = parseOptionalNumber(
                entry?.manualWeightKg ?? entry?.manualWeight ?? entry?.weightKg ?? entry?.weight,
            );
            return { palletName, palletNameKey: normalizeLookupValue(palletName), manualWeightKg };
        });
        if (!weights.length) throw serviceError(400, 'Missing pallet weights');
        const invalid = weights.filter(
            (entry) =>
                !entry.palletName ||
                entry.manualWeightKg === null ||
                !Number.isFinite(entry.manualWeightKg) ||
                entry.manualWeightKg < 0,
        );
        if (invalid.length) throw serviceError(400, 'Invalid pallet weight data', { invalid });
        return weights;
    }

    async function finalizeNoPalletsForTransport({ orderId, pallets, sourceClientId = null }) {
        const parsedOrderId = Number.parseInt(orderId, 10);
        if (!Number.isFinite(parsedOrderId)) throw serviceError(400, 'Invalid warehouse order id');
        const weights = normalizeNoPalletWeights(pallets);
        const waitingStatusId = await workflowStatusesService.resolveStatusId(
            db.prisma,
            STATUS_SCOPE.WAREHOUSE_ORDER,
            WAREHOUSE_ORDER_STATUS.WAITING_FOR_TRANSPORT,
        );
        const palletDeliveredStatusId = await resolvePalletStatusId(
            db.prisma,
            PALLET_STATUS.DELIVERED_BY_DRIVER,
        );

        const result = await db.prisma.$transaction(async (tx) => {
            const existingOrder = await tx.warehouseOrder.findUnique({
                where: { id: parsedOrderId },
                include: {
                    workflowStatus: true,
                    departmentOrders: {
                        where: { isArchived: false },
                        include: {
                            department: { select: { slug: true, name: true } },
                            workflowStatus: true,
                        },
                    },
                },
            });
            if (!existingOrder) throw serviceError(404, 'Warehouse order not found');
            if (isSmallWarehouseOrder(existingOrder)) {
                throw serviceError(
                    409,
                    'No-pallets mode is available only for normal warehouse orders',
                );
            }
            if (!existingOrder.noPallets)
                throw serviceError(409, 'Warehouse order is not in no-pallets mode');
            if (getStatusCode(existingOrder) !== WAREHOUSE_ORDER_STATUS.IN_PRODUCTION_SHORTAGES) {
                throw serviceError(
                    409,
                    'No-pallets transport pallets can be set only after the shortages production stage starts',
                    {
                        code: 'NO_PALLETS_INVALID_STATUS',
                        currentStatus: getStatusCode(existingOrder),
                        requiredStatus: WAREHOUSE_ORDER_STATUS.IN_PRODUCTION_SHORTAGES,
                    },
                );
            }
            const departmentOrders = toArray(existingOrder.departmentOrders);
            const pendingDepartments = departmentOrders.filter(
                (departmentOrder) =>
                    getStatusCode(departmentOrder) !== DEPARTMENT_ORDER_STATUS.SENT_TO_WAREHOUSE,
            );
            if (!departmentOrders.length || pendingDepartments.length) {
                throw serviceError(
                    409,
                    'No-pallets transport pallets can be set only after every department is ready for warehouse',
                    {
                        code: 'NO_PALLETS_DEPARTMENTS_NOT_READY',
                        pendingDepartments: pendingDepartments.map((departmentOrder) => ({
                            id: departmentOrder.id,
                            orderNumber: departmentOrder.legacyId,
                            department: departmentOrder.department?.slug || null,
                            departmentName:
                                departmentOrder.department?.name ||
                                departmentOrder.department?.slug ||
                                null,
                            status: getStatusCode(departmentOrder),
                            statusLabel: getStatusLabel(departmentOrder),
                        })),
                    },
                );
            }

            await tx.warehouseOrderItem.updateMany({
                where: { warehouseOrderId: parsedOrderId },
                data: { palletId: null },
            });
            await tx.orderItem.updateMany({
                where: { order: { sourceWarehouseOrderId: parsedOrderId } },
                data: { palletId: null },
            });
            await tx.pallet.deleteMany({ where: { warehouseOrderId: parsedOrderId } });

            const createdPallets = [];
            for (let index = 0; index < weights.length; index += 1) {
                const pallet = await tx.pallet.create({
                    data: {
                        warehouseOrderId: parsedOrderId,
                        ownerDepartmentId: null,
                        name: `M${String(index + 1).padStart(2, '0')}`,
                        type: null,
                        weight: null,
                        extraWeight: null,
                        manualWeightKg: weights[index],
                        sortOrder: index,
                        statusId: palletDeliveredStatusId,
                        ready: true,
                        readyForTransportAt: new Date(),
                        deliveredAt: new Date(),
                        finishedAt: new Date(),
                        metadata: {
                            noPallets: true,
                            virtualItemsPallet: index === 0,
                        },
                    },
                    select: { id: true },
                });
                createdPallets.push(pallet);
            }

            await tx.warehouseOrderItem.updateMany({
                where: { warehouseOrderId: parsedOrderId },
                data: { palletId: createdPallets[0].id },
            });

            const updatedOrder = await tx.warehouseOrder.update({
                where: { id: parsedOrderId },
                data: {
                    statusId: waitingStatusId,
                    readyAt: existingOrder.readyAt || new Date(),
                },
                include: {
                    workflowStatus: true,
                    departmentOrders: {
                        where: { isArchived: false },
                        include: {
                            department: { select: { slug: true, name: true } },
                            workflowStatus: true,
                            items: { include: { workflowStatus: true } },
                        },
                        orderBy: [{ id: 'asc' }],
                    },
                    pallets: {
                        include: palletInclude(),
                        orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
                    },
                    items: {
                        include: {
                            workflowStatus: true,
                            product: {
                                include: { department: { select: { slug: true, name: true } } },
                            },
                            pallet: { select: { id: true, name: true } },
                        },
                        orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
                    },
                },
            });
            return { order: updatedOrder, previousStatus: getStatusCode(existingOrder) };
        });

        broadcastWarehouseOrderStatusChange(result.order, result.previousStatus, sourceClientId);
        broadcastPalletChange(
            result.order.id,
            {
                type: 'warehouse_no_pallets_finalized',
                warehouseOrderId: result.order.id,
                order: serializeOrder(result.order, { includeItems: true }),
            },
            sourceClientId,
        );
        return serializeOrder(result.order, { includeItems: true });
    }

    async function finalizePalletsForTransport({ orderId, weights, sourceClientId = null }) {
        const parsedOrderId = Number.parseInt(orderId, 10);
        if (!Number.isFinite(parsedOrderId)) throw serviceError(400, 'Invalid warehouse order id');
        const manualWeights = normalizeNamedTransportWeights(weights);
        const waitingStatusId = await workflowStatusesService.resolveStatusId(
            db.prisma,
            STATUS_SCOPE.WAREHOUSE_ORDER,
            WAREHOUSE_ORDER_STATUS.WAITING_FOR_TRANSPORT,
        );
        const palletDeliveredStatusId = await resolvePalletStatusId(
            db.prisma,
            PALLET_STATUS.DELIVERED_BY_DRIVER,
        );

        const result = await db.prisma.$transaction(async (tx) => {
            const existingOrder = await tx.warehouseOrder.findUnique({
                where: { id: parsedOrderId },
                include: {
                    workflowStatus: true,
                    departmentOrders: {
                        where: { isArchived: false },
                        include: {
                            department: { select: { slug: true, name: true } },
                            workflowStatus: true,
                        },
                    },
                },
            });
            if (!existingOrder) throw serviceError(404, 'Warehouse order not found');
            if (isSmallWarehouseOrder(existingOrder)) {
                throw serviceError(
                    409,
                    'Pallet transport is available only for normal warehouse orders',
                );
            }
            if (existingOrder.noPallets)
                throw serviceError(409, 'Warehouse order is in no-pallets mode');
            if (getStatusCode(existingOrder) !== WAREHOUSE_ORDER_STATUS.IN_PRODUCTION_SHORTAGES) {
                throw serviceError(
                    409,
                    'Pallet transport weights can be set only after the shortages production stage starts',
                    {
                        code: 'PALLETS_TRANSPORT_INVALID_STATUS',
                        currentStatus: getStatusCode(existingOrder),
                        requiredStatus: WAREHOUSE_ORDER_STATUS.IN_PRODUCTION_SHORTAGES,
                    },
                );
            }

            const departmentOrders = toArray(existingOrder.departmentOrders);
            const pendingDepartments = departmentOrders.filter(
                (departmentOrder) =>
                    getStatusCode(departmentOrder) !== DEPARTMENT_ORDER_STATUS.SENT_TO_WAREHOUSE,
            );
            if (!departmentOrders.length || pendingDepartments.length) {
                throw serviceError(
                    409,
                    'Pallet transport weights can be set only after every department is ready for warehouse',
                    {
                        code: 'PALLETS_TRANSPORT_DEPARTMENTS_NOT_READY',
                        pendingDepartments: pendingDepartments.map((departmentOrder) => ({
                            id: departmentOrder.id,
                            orderNumber: departmentOrder.legacyId,
                            department: departmentOrder.department?.slug || null,
                            departmentName:
                                departmentOrder.department?.name ||
                                departmentOrder.department?.slug ||
                                null,
                            status: getStatusCode(departmentOrder),
                            statusLabel: getStatusLabel(departmentOrder),
                        })),
                    },
                );
            }

            const transportPallets = await tx.pallet.findMany({
                where: { warehouseOrderId: parsedOrderId },
                orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
                select: { id: true, name: true },
            });
            if (!transportPallets.length) {
                throw serviceError(409, 'Warehouse order has no pallets to weigh', {
                    code: 'PALLETS_TRANSPORT_NO_PALLETS',
                });
            }
            const duplicateInputNames = manualWeights
                .filter(
                    (entry, index, list) =>
                        list.findIndex(
                            (candidate) => candidate.palletNameKey === entry.palletNameKey,
                        ) !== index,
                )
                .map((entry) => entry.palletName);
            if (duplicateInputNames.length) {
                throw serviceError(400, 'Duplicate pallet weights', {
                    code: 'PALLETS_TRANSPORT_DUPLICATE_WEIGHTS',
                    duplicatePallets: [...new Set(duplicateInputNames)],
                });
            }

            const palletsByName = new Map();
            const duplicateExistingNames = [];
            transportPallets.forEach((pallet) => {
                const key = normalizeLookupValue(pallet.name);
                if (palletsByName.has(key)) duplicateExistingNames.push(pallet.name);
                palletsByName.set(key, pallet);
            });
            if (duplicateExistingNames.length) {
                throw serviceError(409, 'Existing pallet names are not unique', {
                    code: 'PALLETS_TRANSPORT_DUPLICATE_PALLETS',
                    duplicatePallets: [...new Set(duplicateExistingNames)],
                });
            }

            const unknownPallets = manualWeights
                .filter((entry) => !palletsByName.has(entry.palletNameKey))
                .map((entry) => entry.palletName);
            const weightsByName = new Map(
                manualWeights.map((entry) => [entry.palletNameKey, entry]),
            );
            const missingPallets = transportPallets
                .filter((pallet) => !weightsByName.has(normalizeLookupValue(pallet.name)))
                .map((pallet) => ({ id: pallet.id, name: pallet.name }));
            if (unknownPallets.length || missingPallets.length) {
                throw serviceError(400, 'Pallet weights must match existing pallets', {
                    code: 'PALLETS_TRANSPORT_WEIGHT_PALLETS_MISMATCH',
                    unknownPallets,
                    missingPallets,
                    pallets: transportPallets,
                });
            }

            const now = new Date();
            for (const pallet of transportPallets) {
                const weight = weightsByName.get(normalizeLookupValue(pallet.name));
                await tx.pallet.update({
                    where: { id: pallet.id },
                    data: {
                        manualWeightKg: weight.manualWeightKg,
                        statusId: palletDeliveredStatusId,
                        ready: true,
                        readyForTransportAt: now,
                        deliveredAt: now,
                        finishedAt: now,
                    },
                });
            }

            const updatedOrder = await tx.warehouseOrder.update({
                where: { id: parsedOrderId },
                data: {
                    statusId: waitingStatusId,
                    readyAt: existingOrder.readyAt || now,
                },
                include: {
                    workflowStatus: true,
                    departmentOrders: {
                        where: { isArchived: false },
                        include: {
                            department: { select: { slug: true, name: true } },
                            workflowStatus: true,
                            items: { include: { workflowStatus: true } },
                        },
                        orderBy: [{ id: 'asc' }],
                    },
                    pallets: {
                        include: palletInclude(),
                        orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
                    },
                    items: {
                        include: {
                            workflowStatus: true,
                            product: {
                                include: { department: { select: { slug: true, name: true } } },
                            },
                            pallet: { select: { id: true, name: true } },
                        },
                        orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
                    },
                },
            });
            return { order: updatedOrder, previousStatus: getStatusCode(existingOrder) };
        });

        broadcastWarehouseOrderStatusChange(result.order, result.previousStatus, sourceClientId);
        broadcastPalletChange(
            result.order.id,
            {
                type: 'warehouse_pallets_transport_finalized',
                warehouseOrderId: result.order.id,
                order: serializeOrder(result.order, { includeItems: true }),
            },
            sourceClientId,
        );
        return serializeOrder(result.order, { includeItems: true });
    }

    async function assignPalletToDepartmentOrder({
        orderId,
        palletId,
        targetOrderId,
        assignedById,
        sourceClientId = null,
    }) {
        const order = await getWarehouseOrderOrThrow(db.prisma, orderId);
        const parsedPalletId = Number.parseInt(palletId, 10);
        const parsedTargetOrderId = Number.parseInt(targetOrderId, 10);
        if (!Number.isFinite(parsedPalletId)) throw serviceError(400, 'Invalid pallet id');
        if (!Number.isFinite(parsedTargetOrderId))
            throw serviceError(400, 'Invalid department order id');

        const pallet = await db.prisma.pallet.findFirst({
            where: { id: parsedPalletId, warehouseOrderId: order.id },
            include: { workflowStatus: true },
        });
        if (!pallet) throw serviceError(404, 'Pallet not found');
        if (isPalletLocked(pallet)) {
            throw serviceError(409, `Paleta ${pallet.name} jest zablokowana przez status.`);
        }

        const departmentOrder = await db.prisma.order.findFirst({
            where: {
                id: parsedTargetOrderId,
                sourceWarehouseOrderId: order.id,
                isArchived: false,
            },
            include: {
                department: { select: { slug: true, name: true } },
            },
        });
        if (!departmentOrder) {
            throw serviceError(400, 'Department order must belong to this warehouse order');
        }

        await db.prisma.palletOrderAssignment.upsert({
            where: {
                palletId_orderId: {
                    palletId: pallet.id,
                    orderId: departmentOrder.id,
                },
            },
            create: stripUndefined({
                palletId: pallet.id,
                orderId: departmentOrder.id,
                assignedById,
            }),
            update: stripUndefined({
                assignedById,
                assignedAt: new Date(),
            }),
        });

        const updatedPallet = await db.prisma.pallet.findUnique({
            where: { id: pallet.id },
            include: palletInclude(),
        });
        await attachAvailableOrderItems(updatedPallet);

        broadcastPalletChange(
            order.id,
            {
                type: 'warehouse_pallet_assigned',
                warehouseOrderId: order.id,
                palletName: pallet.name,
                department: departmentOrder.department?.slug || null,
                departmentName: departmentOrder.department?.name || null,
                orderId: departmentOrder.legacyId || departmentOrder.id,
            },
            sourceClientId,
        );
        await broadcastDepartmentPalletList([departmentOrder.id]);
        return serializePallet(updatedPallet);
    }

    async function removePalletAssignment({
        orderId,
        palletId,
        targetOrderId,
        sourceClientId = null,
    }) {
        const order = await getWarehouseOrderOrThrow(db.prisma, orderId);
        const parsedPalletId = Number.parseInt(palletId, 10);
        const parsedTargetOrderId = Number.parseInt(targetOrderId, 10);
        if (!Number.isFinite(parsedPalletId)) throw serviceError(400, 'Invalid pallet id');
        if (!Number.isFinite(parsedTargetOrderId))
            throw serviceError(400, 'Invalid department order id');

        const pallet = await db.prisma.pallet.findFirst({
            where: { id: parsedPalletId, warehouseOrderId: order.id },
            include: { workflowStatus: true },
        });
        if (!pallet) throw serviceError(404, 'Pallet not found');
        if (isPalletLocked(pallet)) {
            throw serviceError(409, `Paleta ${pallet.name} jest zablokowana przez status.`);
        }

        const assignment = await db.prisma.palletOrderAssignment.findUnique({
            where: {
                palletId_orderId: {
                    palletId: pallet.id,
                    orderId: parsedTargetOrderId,
                },
            },
            include: {
                order: { include: { department: { select: { slug: true, name: true } } } },
            },
        });
        if (!assignment || assignment.order.sourceWarehouseOrderId !== order.id) {
            throw serviceError(404, 'Pallet assignment not found');
        }

        const assignedItems = await db.prisma.orderItem.findMany({
            where: {
                orderId: parsedTargetOrderId,
                palletId: pallet.id,
            },
            include: {
                order: { include: { department: { select: { slug: true, name: true } } } },
            },
        });
        if (assignedItems.length > 0) {
            const department =
                assignment.order.department?.name || assignment.order.department?.slug || 'dział';
            throw serviceError(
                409,
                `Nie można odpiąć palety, bo dział ${department} ma na niej pozycje dla obecnego zamówienia.`,
                {
                    palletId: pallet.id,
                    palletName: pallet.name,
                    departments: blockedItemsDetails(assignedItems),
                },
            );
        }

        await db.prisma.palletOrderAssignment.delete({
            where: {
                palletId_orderId: {
                    palletId: pallet.id,
                    orderId: parsedTargetOrderId,
                },
            },
        });

        const updatedPallet = await db.prisma.pallet.findUnique({
            where: { id: pallet.id },
            include: palletInclude(),
        });
        await attachAvailableOrderItems(updatedPallet);
        broadcastPalletChange(
            order.id,
            {
                type: 'warehouse_pallet_assignment_removed',
                warehouseOrderId: order.id,
                palletName: pallet.name,
                department: assignment.order.department?.slug || null,
                departmentName: assignment.order.department?.name || null,
                orderId: assignment.order.legacyId || assignment.order.id,
            },
            sourceClientId,
        );
        await broadcastDepartmentPalletList([assignment.order.id]);
        return serializePallet(updatedPallet);
    }

    async function addItemToPallet({
        orderId,
        palletId,
        itemId,
        sourceType,
        timestamp,
        sourceClientId = null,
    }) {
        const order = await getWarehouseOrderOrThrow(db.prisma, orderId);
        const parsedPalletId = Number.parseInt(palletId, 10);
        const parsedItemId = Number.parseInt(itemId, 10);
        if (!Number.isFinite(parsedPalletId)) throw serviceError(400, 'Invalid pallet id');
        if (!Number.isFinite(parsedItemId)) throw serviceError(400, 'Invalid item id');

        const pallet = await db.prisma.pallet.findFirst({
            where: { id: parsedPalletId, warehouseOrderId: order.id },
            include: { assignments: true, workflowStatus: true },
        });
        if (!pallet) throw serviceError(404, 'Pallet not found');
        if (isPalletLocked(pallet)) {
            throw serviceError(409, `Paleta ${pallet.name} jest zablokowana przez status.`);
        }

        const allowedOrderIds = new Set(pallet.assignments.map((assignment) => assignment.orderId));
        const item =
            sourceType === 'warehouse'
                ? null
                : await db.prisma.orderItem.findUnique({
                      where: { id: parsedItemId },
                      include: {
                          pallet: { select: { name: true } },
                          order: {
                              include: { department: { select: { slug: true, name: true } } },
                          },
                      },
                  });

        const nextTimestamp = new Date();
        if (!item || item.order?.sourceWarehouseOrderId !== order.id) {
            const warehouseItem = await db.prisma.warehouseOrderItem.findFirst({
                where: { id: parsedItemId, warehouseOrderId: order.id },
                include: {
                    pallet: { select: { name: true } },
                    product: {
                        include: {
                            department: { select: { slug: true, name: true } },
                        },
                    },
                    workflowStatus: true,
                },
            });
            if (!warehouseItem)
                throw serviceError(404, 'Order item not found in this master order');
            const conflict = itemConflict(warehouseItem, timestamp);
            if (conflict) throw conflict;

            const collectedStatusId = await getCollectedWarehouseItemStatusId();
            const updatedWarehouseItem = await updateWarehouseItemStatusAndMerge(db.prisma, warehouseItem, {
                statusId: collectedStatusId,
                statusCode: WAREHOUSE_ORDER_ITEM_STATUS.COLLECTED,
                palletId: pallet.id,
                data: {
                    errorReason: null,
                    updatedAt: nextTimestamp,
                },
                include: warehouseErrorItemInclude(),
            });

            const updatedPallet = await loadPalletWithDetails(pallet.id);
            broadcastPalletChange(
                order.id,
                {
                    type: 'warehouse_pallet_item_added',
                    warehouseOrderId: order.id,
                    palletName: updatedPallet.name,
                    itemId: updatedWarehouseItem.id,
                },
                sourceClientId,
            );
            return serializePallet(updatedPallet);
        }

        if (!allowedOrderIds.has(item.orderId)) {
            throw serviceError(400, 'Pallet is not assigned to this item department order');
        }
        const conflict = itemConflict(item, timestamp);
        if (conflict) throw conflict;

        const updatedItem = await db.prisma.orderItem.update({
            where: { id: item.id },
            data: { palletId: pallet.id, updatedAt: nextTimestamp },
            include: {
                pallet: { select: { name: true } },
                order: { include: { department: { select: { slug: true, name: true } } } },
            },
        });

        const updatedPallet = await loadPalletWithDetails(pallet.id);
        broadcastPalletChange(
            order.id,
            {
                type: 'warehouse_pallet_item_added',
                warehouseOrderId: order.id,
                palletName: updatedPallet.name,
                itemId: item.id,
            },
            sourceClientId,
        );
        broadcastPalletItemFieldChange({
            warehouseOrderId: order.id,
            item: updatedItem,
            palletName: updatedPallet.name,
            serverTimestamp: nextTimestamp.getTime(),
            sourceClientId,
        });
        return serializePallet(updatedPallet);
    }

    async function removeItemFromPallet({
        orderId,
        palletId,
        itemId,
        sourceType,
        timestamp,
        sourceClientId = null,
    }) {
        const order = await getWarehouseOrderOrThrow(db.prisma, orderId);
        const parsedPalletId = Number.parseInt(palletId, 10);
        const parsedItemId = Number.parseInt(itemId, 10);
        if (!Number.isFinite(parsedPalletId)) throw serviceError(400, 'Invalid pallet id');
        if (!Number.isFinite(parsedItemId)) throw serviceError(400, 'Invalid item id');

        const pallet = await db.prisma.pallet.findFirst({
            where: { id: parsedPalletId, warehouseOrderId: order.id },
            include: { workflowStatus: true },
        });
        if (!pallet) throw serviceError(404, 'Pallet not found');
        if (isPalletLocked(pallet)) {
            throw serviceError(409, `Paleta ${pallet.name} jest zablokowana przez status.`);
        }

        const item =
            sourceType === 'warehouse'
                ? null
                : await db.prisma.orderItem.findFirst({
                      where: {
                          id: parsedItemId,
                          palletId: parsedPalletId,
                          order: { sourceWarehouseOrderId: order.id },
                      },
                      include: {
                          pallet: { select: { name: true } },
                          order: {
                              include: { department: { select: { slug: true, name: true } } },
                          },
                      },
                  });
        if (!item) {
            const warehouseItem = await db.prisma.warehouseOrderItem.findFirst({
                where: {
                    id: parsedItemId,
                    palletId: parsedPalletId,
                    warehouseOrderId: order.id,
                },
                include: {
                    pallet: { select: { name: true } },
                },
            });
            if (!warehouseItem) throw serviceError(404, 'Pallet item not found');
            const conflict = itemConflict(warehouseItem, timestamp);
            if (conflict) throw conflict;

            const nextTimestamp = new Date();
            const hasDepartmentOrders = await hasActiveDepartmentOrders(db.prisma, order.id);
            const errorStatusId = hasDepartmentOrders
                ? await getWarehouseItemErrorStatusId()
                : null;
            const notCollectedStatusId = hasDepartmentOrders
                ? null
                : await workflowStatusesService.resolveStatusId(
                      db.prisma,
                      STATUS_SCOPE.WAREHOUSE_ITEM,
                      WAREHOUSE_ORDER_ITEM_STATUS.NOT_COLLECTED,
                  );
            const updatedWarehouseItem = hasDepartmentOrders
                ? await db.prisma.warehouseOrderItem.update({
                      where: { id: warehouseItem.id },
                      data: {
                          palletId: null,
                          statusId: errorStatusId,
                          errorReason:
                              'Pozycja zdjęta z palety magazynowej po podziale zamówienia na działy.',
                          updatedAt: nextTimestamp,
                      },
                      include: warehouseErrorItemInclude(),
                  })
                : await updateWarehouseItemStatusAndMerge(db.prisma, warehouseItem, {
                      statusId: notCollectedStatusId,
                      statusCode: WAREHOUSE_ORDER_ITEM_STATUS.NOT_COLLECTED,
                      data: {
                          errorReason: null,
                          updatedAt: nextTimestamp,
                      },
                      include: warehouseErrorItemInclude(),
                  });
            if (hasDepartmentOrders) notifyWarehouseItemError(updatedWarehouseItem);

            const updatedPallet = await loadPalletWithDetails(parsedPalletId);
            broadcastPalletChange(
                order.id,
                {
                    type: 'warehouse_pallet_item_removed',
                    warehouseOrderId: order.id,
                    palletName: updatedPallet?.name || '',
                    itemId: updatedWarehouseItem.id,
                },
                sourceClientId,
            );
            return serializePallet(updatedPallet);
        }
        const conflict = itemConflict(item, timestamp);
        if (conflict) throw conflict;

        const nextTimestamp = new Date();
        const updatedItem = await db.prisma.orderItem.update({
            where: { id: item.id },
            data: { palletId: null, updatedAt: nextTimestamp },
            include: {
                order: { include: { department: { select: { slug: true, name: true } } } },
            },
        });

        const updatedPallet = await loadPalletWithDetails(parsedPalletId);
        broadcastPalletChange(
            order.id,
            {
                type: 'warehouse_pallet_item_removed',
                warehouseOrderId: order.id,
                palletName: updatedPallet?.name || '',
                itemId: item.id,
            },
            sourceClientId,
        );
        broadcastPalletItemFieldChange({
            warehouseOrderId: order.id,
            item: updatedItem,
            palletName: '',
            serverTimestamp: nextTimestamp.getTime(),
            sourceClientId,
        });
        return serializePallet(updatedPallet);
    }

    async function getErrorWarehouseItem(tx, orderId, itemId) {
        const parsedOrderId = Number.parseInt(orderId, 10);
        const parsedItemId = Number.parseInt(itemId, 10);
        if (!Number.isFinite(parsedOrderId) || !Number.isFinite(parsedItemId)) {
            throw serviceError(400, 'Invalid warehouse order or item id');
        }

        const item = await tx.warehouseOrderItem.findFirst({
            where: {
                id: parsedItemId,
                warehouseOrderId: parsedOrderId,
            },
            include: {
                workflowStatus: true,
                product: {
                    include: { department: { select: { id: true, slug: true, name: true } } },
                },
                warehouseOrder: {
                    select: {
                        id: true,
                        orderNumber: true,
                        company: true,
                        dateTo: true,
                        createdBy: true,
                    },
                },
            },
        });
        if (!item) throw serviceError(404, 'Warehouse order item not found');
        if (getStatusCode(item) !== WAREHOUSE_ORDER_ITEM_STATUS.ERROR) {
            throw serviceError(409, 'Ta akcja jest dostępna tylko dla pozycji w statusie Błąd.');
        }
        return item;
    }

    async function deleteErrorItemFromOrder({ orderId, itemId, sourceClientId = null }) {
        const parsedOrderId = Number.parseInt(orderId, 10);
        const parsedItemId = Number.parseInt(itemId, 10);
        const deleted = await db.prisma.$transaction(async (tx) => {
            const item = await getErrorWarehouseItem(tx, parsedOrderId, parsedItemId);
            await tx.orderItem.deleteMany({ where: { sourceWarehouseOrderItemId: item.id } });
            await tx.warehouseOrderItem.delete({ where: { id: item.id } });
            return item;
        });

        broadcastPalletChange(
            parsedOrderId,
            {
                type: 'warehouse_order_item_deleted',
                warehouseOrderId: parsedOrderId,
                itemId: parsedItemId,
            },
            sourceClientId,
        );
        return { success: true, item: serializeItem(deleted) };
    }

    async function resolveDepartmentOrderForErrorItem(tx, item, createIfMissing) {
        const department = item.product?.department;
        if (!department?.id) throw serviceError(409, 'Produkt nie ma przypisanego działu.');

        const activeOrder = await tx.order.findFirst({
            where: {
                sourceWarehouseOrderId: item.warehouseOrderId,
                departmentId: department.id,
                isArchived: false,
            },
            include: {
                department: { select: { slug: true, name: true } },
            },
            orderBy: [{ id: 'asc' }],
        });
        if (activeOrder) return { departmentOrder: activeOrder, created: false };

        const departmentOrderNumber = `${item.warehouseOrder.orderNumber}-${department.slug}`;
        if (!createIfMissing) {
            throw serviceError(
                409,
                `Brak aktywnego zamówienia działowego ${departmentOrderNumber}. Po potwierdzeniu zostanie utworzone nowe zamówienie działowe dla ${department.name || department.slug}.`,
                {
                    requiresCreation: true,
                    department: department.slug,
                    departmentName: department.name || department.slug,
                    orderNumber: departmentOrderNumber,
                },
            );
        }

        const activeStatusId = await workflowStatusesService.resolveStatusId(
            tx,
            STATUS_SCOPE.DEPARTMENT_ORDER,
            DEPARTMENT_ORDER_STATUS.ACTIVE,
        );
        const duplicateOrder = await tx.order.findUnique({
            where: {
                legacyTab_legacyId_type: {
                    legacyTab: 'orders_list',
                    legacyId: departmentOrderNumber,
                    type: 'standard',
                },
            },
            include: {
                department: { select: { slug: true, name: true } },
            },
        });
        if (duplicateOrder) {
            if (
                duplicateOrder.sourceWarehouseOrderId &&
                duplicateOrder.sourceWarehouseOrderId !== item.warehouseOrderId
            ) {
                throw serviceError(
                    409,
                    `Department order already exists: ${departmentOrderNumber}`,
                );
            }
            const restoredOrder = await tx.order.update({
                where: { id: duplicateOrder.id },
                data: {
                    departmentId: department.id,
                    sourceWarehouseOrderId: item.warehouseOrderId,
                    statusId: activeStatusId,
                    company: item.warehouseOrder.company,
                    isArchived: false,
                    dateTo: item.warehouseOrder.dateTo,
                    createdBy: item.warehouseOrder.createdBy,
                },
                include: {
                    department: { select: { slug: true, name: true } },
                },
            });
            return { departmentOrder: restoredOrder, created: true };
        }

        const departmentOrder = await tx.order.create({
            data: {
                legacyTab: 'orders_list',
                legacyId: departmentOrderNumber,
                departmentId: department.id,
                sourceWarehouseOrderId: item.warehouseOrderId,
                statusId: activeStatusId,
                type: 'standard',
                name: departmentOrderNumber,
                company: item.warehouseOrder.company,
                isArchived: false,
                dateTo: item.warehouseOrder.dateTo,
                createdBy: item.warehouseOrder.createdBy,
            },
            include: {
                department: { select: { slug: true, name: true } },
            },
        });
        return { departmentOrder, created: true };
    }

    function broadcastCreatedDepartmentOrder(order, sourceClientId = null) {
        if (!ordersBroadcast || !order?.department?.slug) return;
        const department = order.department.slug;
        const payload = {
            type: 'new_menu_order',
            department,
            order: {
                id: order.legacyId,
                name: order.name,
                company: order.company,
            },
            ...(sourceClientId ? { sourceClientId } : {}),
        };
        ordersBroadcast.broadcastDepartmentMenuUpdate(department, payload);
        ordersBroadcast.broadcastDepartmentNotification(payload);
    }

    async function sendErrorItemToDepartment({
        orderId,
        itemId,
        createIfMissing = false,
        sourceClientId = null,
    }) {
        const parsedOrderId = Number.parseInt(orderId, 10);
        const parsedItemId = Number.parseInt(itemId, 10);
        const result = await db.prisma.$transaction(async (tx) => {
            const item = await getErrorWarehouseItem(tx, parsedOrderId, parsedItemId);
            const { departmentOrder, created } = await resolveDepartmentOrderForErrorItem(
                tx,
                item,
                Boolean(createIfMissing),
            );

            const laserStatusId = await workflowStatusesService.resolveStatusId(
                tx,
                STATUS_SCOPE.LASER,
                'LASER_WAITING',
            );
            const inProductionStatusId = await getWarehouseItemInProductionStatusId(tx);
            const existingDepartmentItem = await tx.orderItem.findUnique({
                where: { sourceWarehouseOrderItemId: item.id },
                select: { id: true },
            });
            if (existingDepartmentItem) {
                await tx.orderItem.update({
                    where: { id: existingDepartmentItem.id },
                    data: {
                        orderId: departmentOrder.id,
                        productId: item.productId,
                        quantity: item.quantity,
                        palletId: null,
                        statusId: null,
                        laserStatusId,
                        sortOrder: item.sortOrder,
                    },
                });
            } else {
                await tx.orderItem.create({
                    data: {
                        orderId: departmentOrder.id,
                        productId: item.productId,
                        sourceWarehouseOrderItemId: item.id,
                        quantity: item.quantity,
                        palletId: null,
                        statusId: null,
                        laserStatusId,
                        sortOrder: item.sortOrder,
                    },
                });
            }
            const updatedItem = await tx.warehouseOrderItem.update({
                where: { id: item.id },
                data: {
                    palletId: null,
                    statusId: inProductionStatusId,
                    errorReason: null,
                },
                include: {
                    workflowStatus: true,
                    product: { include: { department: { select: { slug: true, name: true } } } },
                    pallet: { select: { id: true, name: true } },
                },
            });
            return { item: updatedItem, departmentOrder, created };
        });

        if (result.created) broadcastCreatedDepartmentOrder(result.departmentOrder, sourceClientId);
        broadcastPalletChange(
            parsedOrderId,
            {
                type: 'warehouse_order_item_sent_to_department',
                warehouseOrderId: parsedOrderId,
                itemId: parsedItemId,
                orderId: result.departmentOrder.legacyId || result.departmentOrder.id,
                department: result.departmentOrder.department?.slug || null,
                departmentName: result.departmentOrder.department?.name || null,
                createdDepartmentOrder: result.created,
            },
            sourceClientId,
        );
        return {
            item: serializeItem(result.item),
            departmentOrder: {
                id: result.departmentOrder.id,
                orderNumber: result.departmentOrder.legacyId,
                department: result.departmentOrder.department?.slug || null,
                departmentName: result.departmentOrder.department?.name || null,
            },
            createdDepartmentOrder: result.created,
        };
    }

    async function addErrorItemToWarehousePallet({
        orderId,
        itemId,
        palletId,
        sourceClientId = null,
    }) {
        const parsedOrderId = Number.parseInt(orderId, 10);
        const parsedItemId = Number.parseInt(itemId, 10);
        const parsedPalletId = Number.parseInt(palletId, 10);
        if (!Number.isFinite(parsedPalletId)) throw serviceError(400, 'Wybierz paletę magazynową.');
        const result = await db.prisma.$transaction(async (tx) => {
            const item = await getErrorWarehouseItem(tx, parsedOrderId, parsedItemId);
            const pallet = await tx.pallet.findFirst({
                where: {
                    id: parsedPalletId,
                    warehouseOrderId: parsedOrderId,
                    ownerDepartmentId: null,
                },
                include: { workflowStatus: true },
            });
            if (!pallet) throw serviceError(409, 'Brak palety magazynowej dla tego zamówienia.');

            if (isPalletLocked(pallet)) {
                throw serviceError(409, `Paleta ${pallet.name} jest zablokowana przez status.`);
            }

            const collectedStatusId = await getCollectedWarehouseItemStatusId(tx);
            const updatedItem = await tx.warehouseOrderItem.update({
                where: { id: item.id },
                data: {
                    palletId: pallet.id,
                    statusId: collectedStatusId,
                    errorReason: null,
                },
                include: {
                    workflowStatus: true,
                    product: { include: { department: { select: { slug: true, name: true } } } },
                    pallet: { select: { id: true, name: true } },
                },
            });
            return { item: updatedItem, pallet };
        });

        broadcastPalletChange(
            parsedOrderId,
            {
                type: 'warehouse_pallet_item_added',
                warehouseOrderId: parsedOrderId,
                palletName: result.pallet.name,
                itemId: parsedItemId,
            },
            sourceClientId,
        );
        return serializeItem(result.item);
    }

    async function getSmallOrderOrThrow(tx, orderId) {
        const parsedOrderId = Number.parseInt(orderId, 10);
        if (!Number.isFinite(parsedOrderId)) throw serviceError(400, 'Invalid warehouse order id');
        const order = await tx.warehouseOrder.findUnique({
            where: { id: parsedOrderId },
            select: { id: true, orderNumber: true, company: true, orderType: true },
        });
        if (!order) throw serviceError(404, 'Warehouse order not found');
        if (!isSmallWarehouseOrder(order)) {
            throw serviceError(409, 'Paczki są dostępne tylko dla małych zamówień magazynowych');
        }
        return order;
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

    async function listPackages(orderId) {
        const parsedOrderId = Number.parseInt(orderId, 10);
        return db.prisma.$transaction(async (tx) => {
            await getSmallOrderOrThrow(tx, parsedOrderId);
            const packages = await tx.warehouseOrderPackage.findMany({
                where: { warehouseOrderId: parsedOrderId },
                include: packageInclude(),
                orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
            });
            await attachAvailablePackageItems(packages, parsedOrderId, tx);
            return packages.map(serializePackage);
        });
    }

    async function createPackage({ orderId, data = {}, sourceClientId = null }) {
        const parsedOrderId = Number.parseInt(orderId, 10);
        const result = await db.prisma.$transaction(async (tx) => {
            const order = await getSmallOrderOrThrow(tx, parsedOrderId);
            const name = normalizePackageName(data.name) || (await nextPackageName(tx, order.id));
            const weightKg = parseOptionalNumber(data.weightKg ?? data.weight);
            if (Number.isNaN(weightKg) || weightKg < 0)
                throw serviceError(400, 'Invalid package weight');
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
            await attachAvailablePackageItems(pkg, order.id, tx);
            return { order, package: pkg };
        });
        broadcastPalletChange(
            result.order.id,
            {
                type: 'warehouse_package_created',
                warehouseOrderId: result.order.id,
                packageId: result.package.id,
                packageName: result.package.name,
            },
            sourceClientId,
        );
        return serializePackage(result.package);
    }

    async function updatePackage({ orderId, packageId, data = {}, sourceClientId = null }) {
        const parsedOrderId = Number.parseInt(orderId, 10);
        const parsedPackageId = Number.parseInt(packageId, 10);
        if (!Number.isFinite(parsedPackageId)) throw serviceError(400, 'Invalid package id');
        const result = await db.prisma.$transaction(async (tx) => {
            const order = await getSmallOrderOrThrow(tx, parsedOrderId);
            const existing = await tx.warehouseOrderPackage.findFirst({
                where: { id: parsedPackageId, warehouseOrderId: order.id },
                select: { id: true },
            });
            if (!existing) throw serviceError(404, 'Package not found');
            const name = data.name === undefined ? undefined : normalizePackageName(data.name);
            const weightKg =
                data.weightKg === undefined && data.weight === undefined
                    ? undefined
                    : parseOptionalNumber(data.weightKg ?? data.weight);
            if (Number.isNaN(weightKg) || weightKg < 0)
                throw serviceError(400, 'Invalid package weight');
            const pkg = await tx.warehouseOrderPackage.update({
                where: { id: parsedPackageId },
                data: stripUndefined({ name: name || undefined, weightKg }),
                include: packageInclude(),
            });
            await attachAvailablePackageItems(pkg, order.id, tx);
            return { order, package: pkg };
        });
        broadcastPalletChange(
            result.order.id,
            {
                type: 'warehouse_package_data_changed',
                warehouseOrderId: result.order.id,
                packageId: result.package.id,
                packageName: result.package.name,
            },
            sourceClientId,
        );
        return serializePackage(result.package);
    }

    async function deletePackage({ orderId, packageId, sourceClientId = null }) {
        const parsedOrderId = Number.parseInt(orderId, 10);
        const parsedPackageId = Number.parseInt(packageId, 10);
        if (!Number.isFinite(parsedPackageId)) throw serviceError(400, 'Invalid package id');
        const result = await db.prisma.$transaction(async (tx) => {
            const order = await getSmallOrderOrThrow(tx, parsedOrderId);
            const pkg = await tx.warehouseOrderPackage.findFirst({
                where: { id: parsedPackageId, warehouseOrderId: order.id },
                select: {
                    id: true,
                    name: true,
                    _count: { select: { items: true } },
                },
            });
            if (!pkg) throw serviceError(404, 'Package not found');
            if (pkg._count.items > 0) {
                throw serviceError(
                    409,
                    'Nie można usunąć paczki, która ma przypisane produkty',
                );
            }
            await tx.warehouseOrderPackage.delete({ where: { id: pkg.id } });
            return { order, package: pkg };
        });
        broadcastPalletChange(
            result.order.id,
            {
                type: 'warehouse_package_deleted',
                warehouseOrderId: result.order.id,
                packageId: result.package.id,
                packageName: result.package.name,
            },
            sourceClientId,
        );
        return { success: true };
    }

    async function addItemToPackage({ orderId, packageId, itemId, sourceClientId = null }) {
        const parsedOrderId = Number.parseInt(orderId, 10);
        const parsedPackageId = Number.parseInt(packageId, 10);
        const parsedItemId = Number.parseInt(itemId, 10);
        if (!Number.isFinite(parsedPackageId) || !Number.isFinite(parsedItemId)) {
            throw serviceError(400, 'Invalid package or item id');
        }
        const result = await db.prisma.$transaction(async (tx) => {
            const order = await getSmallOrderOrThrow(tx, parsedOrderId);
            const pkg = await tx.warehouseOrderPackage.findFirst({
                where: { id: parsedPackageId, warehouseOrderId: order.id },
                select: { id: true, name: true },
            });
            if (!pkg) throw serviceError(404, 'Package not found');
            const item = await tx.warehouseOrderItem.findFirst({
                where: { id: parsedItemId, warehouseOrderId: order.id },
                include: warehouseErrorItemInclude(),
            });
            if (!item) throw serviceError(404, 'Warehouse order item not found');
            const collectedStatusId = await getCollectedWarehouseItemStatusId(tx);
            const updatedItem = await updateWarehouseItemStatusAndMerge(tx, item, {
                statusId: collectedStatusId,
                statusCode: WAREHOUSE_ORDER_ITEM_STATUS.COLLECTED,
                packageId: pkg.id,
                data: { errorReason: null },
                include: warehouseErrorItemInclude(),
            });
            return { order, package: pkg, item: updatedItem };
        });
        broadcastPalletChange(
            result.order.id,
            {
                type: 'warehouse_package_item_added',
                warehouseOrderId: result.order.id,
                packageId: result.package.id,
                packageName: result.package.name,
                itemId: result.item.id,
            },
            sourceClientId,
        );
        return serializeItem(result.item);
    }

    async function removeItemFromPackage({ orderId, packageId, itemId, sourceClientId = null }) {
        const parsedOrderId = Number.parseInt(orderId, 10);
        const parsedPackageId = Number.parseInt(packageId, 10);
        const parsedItemId = Number.parseInt(itemId, 10);
        if (!Number.isFinite(parsedPackageId) || !Number.isFinite(parsedItemId)) {
            throw serviceError(400, 'Invalid package or item id');
        }
        const result = await db.prisma.$transaction(async (tx) => {
            const order = await getSmallOrderOrThrow(tx, parsedOrderId);
            const pkg = await tx.warehouseOrderPackage.findFirst({
                where: { id: parsedPackageId, warehouseOrderId: order.id },
                select: { id: true, name: true },
            });
            if (!pkg) throw serviceError(404, 'Package not found');
            const updatedItem = await tx.warehouseOrderItem.findFirst({
                where: { id: parsedItemId, warehouseOrderId: order.id, packageId: pkg.id },
                include: warehouseErrorItemInclude(),
            });
            if (!updatedItem) throw serviceError(404, 'Warehouse order item not found');
            const notCollectedStatusId = await workflowStatusesService.resolveStatusId(
                tx,
                STATUS_SCOPE.WAREHOUSE_ITEM,
                WAREHOUSE_ORDER_ITEM_STATUS.NOT_COLLECTED,
            );
            const detached = await updateWarehouseItemStatusAndMerge(tx, updatedItem, {
                statusId: notCollectedStatusId,
                statusCode: WAREHOUSE_ORDER_ITEM_STATUS.NOT_COLLECTED,
                data: { errorReason: null },
                include: warehouseErrorItemInclude(),
            });
            return { order, package: pkg, item: detached };
        });
        broadcastPalletChange(
            result.order.id,
            {
                type: 'warehouse_package_item_removed',
                warehouseOrderId: result.order.id,
                packageId: result.package.id,
                packageName: result.package.name,
                itemId: result.item.id,
            },
            sourceClientId,
        );
        return serializeItem(result.item);
    }

    async function finishPackage({ orderId, packageId, data = {}, sourceClientId = null }) {
        const parsedOrderId = Number.parseInt(orderId, 10);
        const parsedPackageId = Number.parseInt(packageId, 10);
        if (!Number.isFinite(parsedPackageId)) throw serviceError(400, 'Invalid package id');
        const weightKg = parseOptionalNumber(data.weightKg ?? data.weight);
        if (Number.isNaN(weightKg) || weightKg < 0)
            throw serviceError(400, 'Invalid package weight');

        const result = await db.prisma.$transaction(async (tx) => {
            const order = await getSmallOrderOrThrow(tx, parsedOrderId);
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
                throw serviceError(409, 'Package can be finished only with collected items', {
                    itemIds: notCollectedItems.map((item) => item.id),
                });
            }

            const updated = await tx.warehouseOrderPackage.update({
                where: { id: pkg.id },
                data: {
                    statusId: await resolvePackageStatusId(tx, WAREHOUSE_PACKAGE_STATUS.READY),
                    ...(weightKg !== null ? { weightKg } : {}),
                },
                include: packageInclude(),
            });
            return { order, package: updated };
        });
        broadcastPalletChange(
            result.order.id,
            {
                type: 'warehouse_package_finished',
                warehouseOrderId: result.order.id,
                packageId: result.package.id,
                packageName: result.package.name,
                status: getStatusCode(result.package),
                statusLabel: getStatusLabel(result.package),
            },
            sourceClientId,
        );
        return serializePackage(result.package);
    }

    async function generatePackageGlsLabel({
        orderId,
        packageId,
        data = {},
        sourceClientId = null,
    }) {
        const parsedOrderId = Number.parseInt(orderId, 10);
        const parsedPackageId = Number.parseInt(packageId, 10);

        if (!Number.isFinite(parsedOrderId)) {
            throw serviceError(400, 'Invalid warehouse order id');
        }

        if (!Number.isFinite(parsedPackageId)) {
            throw serviceError(400, 'Invalid package id');
        }

        if (!glsService) {
            throw serviceError(500, 'GLS service is not configured');
        }

        const result = await db.prisma.$transaction(async (tx) => {
            const order = await getSmallOrderOrThrow(tx, parsedOrderId);

            const pkg = await tx.warehouseOrderPackage.findFirst({
                where: {
                    id: parsedPackageId,
                    warehouseOrderId: order.id,
                },
                include: packageInclude(),
            });

            if (!pkg) {
                throw serviceError(404, 'Package not found');
            }

            if (!pkg.items.length) {
                throw serviceError(409, 'Paczka nie ma przypisanych pozycji');
            }

            const weightKg = Number(pkg.weightKg ?? packageProductsWeight(pkg.items));

            if (!Number.isFinite(weightKg) || weightKg <= 0) {
                throw serviceError(
                    409,
                    'Package requires a positive weight before GLS label generation',
                );
            }

            const contractor = await findContractorByName(tx, order.company);

            if (!contractor) {
                throw serviceError(
                    409,
                    `Nie znaleziono aktywnej firmy "${order.company}" w bazie`,
                    {
                        code: 'CONTRACTOR_NOT_FOUND',
                        contractor: order.company,
                    },
                );
            }

            const missingAddressFields = [
                ['street', contractor.street],
                ['buildingNumber', contractor.buildingNumber],
                ['city', contractor.city],
                ['postalCode', contractor.postalCode],
                ['country', contractor.country],
            ]
                .filter(([, value]) => !normalizeText(value))
                .map(([field]) => field);

            if (missingAddressFields.length) {
                throw serviceError(409, `Firma "${contractor.name}" nie ma kompletnego adresu`, {
                    code: 'CONTRACTOR_ADDRESS_INCOMPLETE',
                    contractorId: contractor.id,
                    contractor: contractor.name,
                    missingFields: missingAddressFields,
                });
            }

            return {
                order,
                package: pkg,
                contractor,
                weightKg,
            };
        });

        let sessionId = null;
        let parcelId = null;
        let labelBase64 = null;
        let glsRequest = null;

        try {
            sessionId = await glsService.loginUser();

            const contractor = result.contractor;

            const street = [
                normalizeText(contractor.street),
                normalizeText(contractor.buildingNumber),
            ]
                .filter(Boolean)
                .join(' ');

            const consignPrepData = {
                rname1: normalizeText(contractor.name),
                rcountry: normalizeText(contractor.country).toUpperCase(),
                rzipcode: normalizeText(contractor.postalCode),
                rcity: normalizeText(contractor.city),
                rstreet: street,
                references: normalizeText(data.references) || result.order.orderNumber,
                quantity: 1,
                weight: Math.min(result.weightKg, 30),
            };

            glsRequest = {
                consign_prep_data: consignPrepData,
            };

            parcelId = await glsService.insertPreparingBox({
                session: sessionId,
                ...glsRequest,
            });

            labelBase64 = await glsService.getConsignLabel(sessionId, parcelId);
        } catch (error) {
            if (error?.status) {
                throw error;
            }

            throw serviceError(502, `GLS label generation failed: ${error.message || error}`);
        } finally {
            if (sessionId) {
                try {
                    await glsService.logoutUser(sessionId);
                } catch (logoutError) {
                    console.warn('GLS logout failed:', logoutError.message || logoutError);
                }
            }
        }

        const glsArtifacts = persistGlsPackageArtifacts(baseDir, {
            order: result.order,
            pkg: result.package,
            trigger: 'manual_gls_label',
            request: {
                ...glsRequest,
                contractor: {
                    id: result.contractor.id,
                    name: result.contractor.name,
                    street: result.contractor.street,
                    buildingNumber: result.contractor.buildingNumber,
                    city: result.contractor.city,
                    postalCode: result.contractor.postalCode,
                    country: result.contractor.country,
                },
            },
            response: {
                parcelId: String(parcelId),
                parcelNumber: String(parcelId),
                labelBase64,
                labelExtension: 'pdf',
                labelFormat: 'pdf',
            },
        });

        if (!glsArtifacts.labelPath) {
            throw serviceError(500, 'GLS label was generated but could not be saved');
        }

        const publicLabelPath = toPublicUploadPath(glsArtifacts.labelPath);

        if (result.package.glsLabelPath && glsArtifacts.labelPath !== result.package.glsLabelPath) {
            deleteStoredGlsLabel(
                baseDir,
                result.package.glsMetadata?.storagePath || result.package.glsLabelPath,
            );
        }

        result.package = await db.prisma.warehouseOrderPackage.update({
            where: {
                id: result.package.id,
            },
            data: {
                glsParcelId: String(parcelId),
                glsParcelNumber: String(parcelId),
                glsLabelPath: publicLabelPath,
                glsLabelCreatedAt: new Date(),
                glsMetadata: glsArtifacts,
            },
            include: packageInclude(),
        });

        broadcastPalletChange(
            result.order.id,
            {
                type: 'warehouse_package_gls_label_generated',
                warehouseOrderId: result.order.id,
                packageId: result.package.id,
                packageName: result.package.name,
                glsParcelNumber: result.package.glsParcelNumber,
            },
            sourceClientId,
        );

        return serializePackage(result.package);
    }

    async function printPackageLabel({ orderId, packageId, sourceClientId = null }) {
        const parsedOrderId = Number.parseInt(orderId, 10);
        const parsedPackageId = Number.parseInt(packageId, 10);

        if (!Number.isFinite(parsedOrderId)) {
            throw serviceError(400, 'Invalid warehouse order id');
        }

        if (!Number.isFinite(parsedPackageId)) {
            throw serviceError(400, 'Invalid package id');
        }

        const result = await db.prisma.$transaction(async (tx) => {
            const order = await getSmallOrderOrThrow(tx, parsedOrderId);

            const pkg = await tx.warehouseOrderPackage.findFirst({
                where: {
                    id: parsedPackageId,
                    warehouseOrderId: order.id,
                },
                include: packageInclude(),
            });

            if (!pkg) {
                throw serviceError(404, 'Package not found');
            }

            if (!pkg.glsLabelPath) {
                throw serviceError(409, 'Paczka nie ma wygenerowanej etykiety GLS', {
                    code: 'GLS_LABEL_MISSING',
                    packageId: pkg.id,
                });
            }

            resolveExistingUploadPath(baseDir, pkg.glsLabelPath);

            // Tymczasowy hardcode — klient druku musi należeć
            // dokładnie do działu Magazyn Laskowa.
            const warehouseDepartment = await tx.department.findFirst({
                where: {
                    name: 'Magazyn Laskowa',
                    active: 1,
                },
                select: {
                    id: true,
                },
            });

            if (!warehouseDepartment) {
                throw serviceError(
                    409,
                    'Department "Magazyn Laskowa" is not configured or is inactive',
                );
            }

            const printClient = await tx.printClient.findFirst({
                where: {
                    active: 1,
                    departmentId: warehouseDepartment.id,
                },
                orderBy: [
                    {
                        id: 'asc',
                    },
                ],
                select: {
                    id: true,
                },
            });

            if (!printClient) {
                throw serviceError(
                    409,
                    'No active print client configured for department "Magazyn Laskowa"',
                );
            }

            const statusId = await workflowStatusesService.resolveStatusId(
                tx,
                STATUS_SCOPE.PRINT_JOB,
                PRINT_JOB_STATUS.PENDING,
            );

            const printJob = await tx.printJob.create({
                data: {
                    printClientId: printClient.id,
                    departmentId: warehouseDepartment.id,

                    skuCode: null,
                    productName: null,
                    filePath: pkg.glsLabelPath,

                    quantity: 1,
                    isColor: 0,
                    printSize: 'medium',
                    statusId,

                    payload: JSON.stringify({
                        type: 'file',
                        jobType: 'warehouse_package_label',
                        warehouseOrderId: order.id,
                        warehouseOrderNumber: order.orderNumber,
                        packageId: pkg.id,
                        packageName: pkg.name,
                        glsParcelNumber: pkg.glsParcelNumber || null,
                    }),
                },
                select: {
                    id: true,
                },
            });

            const updatedPackage = await tx.warehouseOrderPackage.update({
                where: {
                    id: pkg.id,
                },
                data: {
                    printJobId: printJob.id,
                },
                include: packageInclude(),
            });

            return {
                order,
                package: updatedPackage,
                printJobId: printJob.id,
            };
        });

        broadcastPalletChange(
            result.order.id,
            {
                type: 'warehouse_package_label_print_requested',
                warehouseOrderId: result.order.id,
                packageId: result.package.id,
                packageName: result.package.name,
                printJobId: result.printJobId,
            },
            sourceClientId,
        );

        return {
            package: serializePackage(result.package),
            printJobId: result.printJobId,
        };
    }

    return {
        addItemToPackage,
        addItemToPallet,
        addErrorItemToWarehousePallet,
        assignPalletToDepartmentOrder,
        archiveOrder,
        createOrder,
        createPackage,
        createPallet,
        deletePackage,
        deletePallet,
        finalizePalletsForTransport,
        finalizeNoPalletsForTransport,
        finishPackage,
        generatePackageGlsLabel,
        getItemStatuses: () =>
            workflowStatusesService.listStatuses({ scope: STATUS_SCOPE.WAREHOUSE_ITEM }),
        getOrder,
        getPublicOrder,
        getOrderStatuses: () =>
            workflowStatusesService.listStatuses({ scope: STATUS_SCOPE.WAREHOUSE_ORDER }),
        listPackages,
        listPallets,
        listOrders,
        printPackageLabel,
        deleteErrorItemFromOrder,
        removeItemFromPackage,
        removeItemFromPallet,
        removePalletAssignment,
        restoreOrder,
        sendErrorItemToDepartment,
        updatePallet,
        updatePackage,
        updateItemStatus,
        updateOrderStatus,
        validateItems,
    };
}

module.exports = createWarehouseOrdersService;
