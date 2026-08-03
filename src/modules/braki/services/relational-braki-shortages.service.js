const DEFAULT_DEPARTMENT = 'progi';
const PRODUCT_DEPARTMENTS = ['progi', 'blotniki', 'ss', 'opaski'];
const {
    SHORTAGE_STATUS,
    WAREHOUSE_ORDER_ITEM_STATUS,
} = require('../../../shared/constants/statuses.constants');
const {
    STATUS_SCOPE,
    createWorkflowStatusesService,
} = require('../../statuses/workflow-statuses.service');
const { getProductAssigneeData } = require('../../products/product-assignee.mapper');

function normalizeText(value) {
    if (value === null || value === undefined) return null;
    const normalized = String(value).trim();
    return normalized.length ? normalized : null;
}

function normalizeSku(value) {
    return normalizeText(value)?.toUpperCase() || null;
}

function parseQuantity(order) {
    const value = order?.Sztuki ?? order?.['Ilość'] ?? order?.Ilosc ?? order?.quantity ?? 1;
    const quantity = Number.parseInt(String(value).replace(',', '.'), 10);
    return Number.isFinite(quantity) && quantity > 0 ? quantity : 1;
}

function getDepartmentFromTab(tab) {
    if (tab === 'braki_orders') return DEFAULT_DEPARTMENT;
    if (!tab || !tab.startsWith('braki_orders_')) return null;

    const department = tab.replace('braki_orders_', '');
    return PRODUCT_DEPARTMENTS.includes(department) ? department : null;
}

function getShortageId(order, fallback) {
    return normalizeText(order?.id) || normalizeText(order?.shortageId) || normalizeText(fallback);
}

function getModel(order, skuCode) {
    return (
        normalizeText(order?.Nazwa) ||
        normalizeText(order?.Model) ||
        normalizeText(order?.model) ||
        skuCode
    );
}

function getStatus(order, isArchived) {
    return normalizeText(order?.StatusCode || order?.Status || order?.status)
        || (isArchived ? SHORTAGE_STATUS.ARCHIVED : SHORTAGE_STATUS.TODO);
}

function getTimestamp(order) {
    return (
        normalizeText(order?.timestamp) ||
        normalizeText(order?.['Data dodania']) ||
        normalizeText(order?.createdAt) ||
        normalizeText(order?.lastModified) ||
        new Date().toISOString()
    );
}

function parseDate(value) {
    if (!value) return null;
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
}

function getArchivedAt(order, isArchived) {
    if (!isArchived) return null;

    if (order?.archivedAtTimestamp) {
        const date = new Date(Number(order.archivedAtTimestamp));
        if (!Number.isNaN(date.getTime())) return date;
    }

    return (
        parseDate(order?.archivedAt) ||
        parseDate(order?.sentToCustomerAt) ||
        parseDate(order?.sentToMagazynAt) ||
        new Date()
    );
}

function getFinishedAt(order) {
    const finishedAt = parseDate(order?.finishedAt || order?.['Data Gotowe']);
    if (finishedAt) return finishedAt;
    const status = String(getStatus(order, false) || '').trim().toUpperCase();
    return status === SHORTAGE_STATUS.DONE || normalizeText(getStatus(order, false)) === 'gotowe'
        ? new Date()
        : null;
}

function getAssignee(order) {
    return normalizeText(order?.assignedTo || order?.['Do kogo'] || order?.Osoba);
}

function getCreatedBy(order) {
    return normalizeText(order?.createdBy || order?.creatorIp);
}

function getCreatedByNick(order) {
    return normalizeText(order?.createdByNick || order?.creatorNick);
}

function getImagePath(order) {
    return normalizeText(order?.imagePath || order?.photoPath);
}

function getLaserName(order) {
    return normalizeText(order?.Laser || order?.laser);
}

function isEmptyLaserName(value) {
    const laserName = normalizeText(value);
    if (!laserName) return true;
    return ['brak', '--', '-- brak --'].includes(laserName.toLowerCase());
}

function createRelationalBrakiShortagesService({ db }) {
    const workflowStatusesService = createWorkflowStatusesService({ db });

    async function getDepartment(departmentSlug = DEFAULT_DEPARTMENT) {
        const slug = normalizeText(departmentSlug)?.toLowerCase() || DEFAULT_DEPARTMENT;
        const department = await db.prisma.department.findUnique({
            where: { slug },
            select: { id: true, slug: true },
        });
        if (!department) throw new Error(`Department not found: ${slug}`);
        return department;
    }

    async function getProductForShortage(order) {
        const skuCode = normalizeSku(order?.SKU || order?.sku || order?.skuCode);
        if (!skuCode) return null;

        const product = await db.prisma.product.findUnique({
            where: { skuCode },
            select: { id: true, assignedToId: true },
        });
        if (product) {
            const assignedTo = getAssignee(order);
            if (assignedTo && !product.assignedToId) {
                await db.prisma.product.update({
                    where: { id: product.id },
                    data: await getProductAssigneeData(db.prisma, assignedTo),
                });
            }
            return { id: product.id };
        }

        return null;
    }

    async function findLaserByName(name) {
        const laserName = getLaserName({ Laser: name });
        if (isEmptyLaserName(laserName)) return null;

        return db.prisma.laser.findUnique({
            where: { name: laserName },
            select: { id: true },
        });
    }

    async function upsertShortageFromOrder({
        departmentSlug,
        order,
        source = 'Braki',
        isArchived = false,
    }) {
        const department = await getDepartment(departmentSlug);
        const product = await getProductForShortage(order);
        const laser = await findLaserByName(getLaserName(order));
        const skuCode = normalizeSku(order?.SKU || order?.sku || order?.skuCode);
        const dimension = normalizeText(order?.Wymiar || order?.['szt.']);
        const statusId = await workflowStatusesService.resolveStatusId(
            db.prisma,
            STATUS_SCOPE.SHORTAGE,
            getStatus(order, isArchived),
            {
                defaultCode: isArchived ? SHORTAGE_STATUS.ARCHIVED : SHORTAGE_STATUS.TODO,
                departmentSlug,
            },
        );

        const shortageId = getShortageId(order);
        if (!shortageId) return null;

        const data = {
            departmentId: department.id,
            productId: product?.id || null,
            productName: getModel(order, skuCode),
            skuCode,
            dimension,
            shortageId,
            quantity: parseQuantity(order),
            reason: normalizeText(order?.reason || order?.Powod || order?.Uwagi) || 'Brak na magazynie',
            imagePath: getImagePath(order),
            source,
            orderId: normalizeText(order?.orderId) || shortageId,
            timestamp: getTimestamp(order),
            createdBy: getCreatedBy(order),
            createdByNick: getCreatedByNick(order),
            statusId,
            isArchived,
            finishedAt: getFinishedAt(order),
            archivedAt: getArchivedAt(order, isArchived),
            laserId: laser?.id || null,
        };

        return db.prisma.brakiShortage.upsert({
            where: { shortageId },
            create: data,
            update: data,
        });
    }

    async function markArchived({ shortageId, departmentSlug, order }) {
        const id = normalizeText(shortageId) || getShortageId(order);
        if (!id) return null;

        const existing = await db.prisma.brakiShortage.findUnique({
            where: { shortageId: id },
            select: {
                id: true,
                cutAt: true,
                laserId: true,
                sourceWarehouseOrderId: true,
                sourceWarehouseOrderItemId: true,
            },
        });
        if (!existing && order) {
            return upsertShortageFromOrder({
                departmentSlug,
                order: { ...order, id },
                source: 'Braki',
                isArchived: true,
            });
        }
        if (!existing) return null;

        const [archivedStatusId, warehouseReadyStatusId] = await Promise.all([
            workflowStatusesService.resolveStatusId(
                db.prisma,
                STATUS_SCOPE.SHORTAGE,
                SHORTAGE_STATUS.ARCHIVED,
                { departmentSlug },
            ),
            existing.sourceWarehouseOrderItemId
                ? workflowStatusesService.resolveStatusId(
                    db.prisma,
                    STATUS_SCOPE.WAREHOUSE_ITEM,
                    WAREHOUSE_ORDER_ITEM_STATUS.PRODUCTION_READY,
                )
                : Promise.resolve(null),
        ]);

        return db.prisma.$transaction(async (tx) => {
            const archivedShortage = await tx.brakiShortage.update({
                where: { shortageId: id },
                data: {
                    isArchived: true,
                    ...(existing.laserId && !existing.cutAt ? { cutAt: new Date() } : {}),
                    archivedAt: getArchivedAt(order, true),
                    statusId: archivedStatusId,
                },
                include: {
                    department: { select: { slug: true, name: true } },
                    sourceWarehouseOrder: { select: { id: true, orderNumber: true } },
                    sourceWarehouseOrderItem: {
                        include: {
                            product: true,
                            workflowStatus: true,
                        },
                    },
                },
            });

            if (existing.sourceWarehouseOrderItemId && warehouseReadyStatusId) {
                await tx.warehouseOrderItem.update({
                    where: { id: existing.sourceWarehouseOrderItemId },
                    data: { statusId: warehouseReadyStatusId },
                });
            }

            return archivedShortage;
        });
    }

    return {
        getDepartmentFromTab,
        markArchived,
        upsertShortageFromOrder,
    };
}

module.exports = createRelationalBrakiShortagesService;
