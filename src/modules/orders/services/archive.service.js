const createRelationalOrdersService = require('./relational-orders.service');
const createRelationalBrakiShortagesService = require('../../braki/services/relational-braki-shortages.service');
const { getProductAssigneeName } = require('../../products/product-assignee.mapper');
const {
    getStatusCode,
    getStatusLabel,
} = require('../../statuses/workflow-statuses.service');

function createServiceError(code, cause) {
    const error = new Error(code);
    error.code = code;
    error.cause = cause;
    return error;
}

function parseArchiveTimestamp(order) {
    if (!order) return 0;
    const numericDate = Number(
        order.archivedAtTimestamp || order.lastModified || order.createdAt || 0,
    );
    if (Number.isFinite(numericDate) && numericDate > 0) return numericDate;

    const dateValue =
        order.archivedAt || order.date || order.lastModified || order.createdAt || order['Data dodania'];
    if (!dateValue) return 0;

    if (typeof dateValue === 'string') {
        const plDate = dateValue.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
        if (plDate)
            return new Date(Number(plDate[3]), Number(plDate[2]) - 1, Number(plDate[1])).getTime();
        const dashDate = dateValue.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
        if (dashDate)
            return new Date(
                Number(dashDate[1]),
                Number(dashDate[2]) - 1,
                Number(dashDate[3]),
            ).getTime();
    }

    const parsed = new Date(dateValue).getTime();
    return Number.isFinite(parsed) ? parsed : 0;
}

function parseArchiveDateBoundary(value, endOfDay = false) {
    if (!value) return null;
    const date = new Date(`${value}T${endOfDay ? '23:59:59.999' : '00:00:00.000'}`);
    return Number.isNaN(date.getTime()) ? null : date;
}

function getArchiveDateRange(query = {}) {
    const from = parseArchiveDateBoundary(query.dateFrom);
    const to = parseArchiveDateBoundary(query.dateTo, true);
    const range = {};
    if (from) range.gte = from;
    if (to) range.lte = to;
    return Object.keys(range).length ? range : null;
}

function filterArchiveByRange(data, query) {
    const from = parseArchiveDateBoundary(query.dateFrom);
    const to = parseArchiveDateBoundary(query.dateTo, true);
    if (!from && !to) return data;

    return data.filter((order) => {
        const timestamp = parseArchiveTimestamp(order);
        if (!timestamp) return false;
        return timestamp >= (from?.getTime() ?? Number.NEGATIVE_INFINITY)
            && timestamp <= (to?.getTime() ?? Number.POSITIVE_INFINITY);
    });
}

function getArchiveHeaders(data) {
    return data.map((order) => ({
        id: order.id,
        name: order.name,
        Nazwa: order.Nazwa,
        company: order.company,
        archivedAt: order.archivedAt,
        archivedAtTimestamp: order.archivedAtTimestamp,
        createdAt: order.createdAt,
        date: order.date,
        dateFrom: order.dateFrom,
        dateTo: order.dateTo,
        sentToMagazynAt: order.sentToMagazynAt,
        sentToCustomerAt: order.sentToCustomerAt,
        totalOrders: order.totalOrders,
        totalCompleted: order.totalCompleted,
        progressValue: order.progressValue,
    }));
}

function toArchiveDate(value) {
    if (!value) return undefined;
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return undefined;
    return date.toISOString().slice(0, 10);
}

function toWarehouseArchiveHeader(order) {
    const items = Array.isArray(order.items) ? order.items : [];
    const totalOrders = items.reduce((sum, item) => sum + (item.quantity || 0), 0);
    const totalCompleted = items
        .filter((item) => item.workflowStatus?.isTerminal)
        .reduce((sum, item) => sum + (item.quantity || 0), 0);

    return {
        id: order.id,
        name: order.orderNumber,
        Nazwa: order.orderNumber,
        company: order.company,
        status: order.workflowStatus?.code,
        statusLabel: order.workflowStatus?.label,
        archivedAt: toArchiveDate(order.archivedAt),
        archivedAtTimestamp: order.archivedAt?.getTime?.(),
        createdAt: toArchiveDate(order.createdAt),
        dateTo: toArchiveDate(order.dateTo),
        totalOrders,
        totalCompleted,
        progressValue: totalOrders > 0 ? Math.round((totalCompleted / totalOrders) * 100) : 0,
    };
}

function toLegacyDate(value) {
    if (!value) return undefined;
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return undefined;

    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

function toLegacyBrakiArchiveOrder(shortage) {
    const archivedAt = shortage.archivedAt || null;
    const productName = shortage.product?.model || shortage.productName || '';
    const skuCode = shortage.product?.skuCode || shortage.skuCode || '';
    const dimension = shortage.product?.dimension || shortage.dimension || '';

    return {
        id: shortage.shortageId,
        shortageId: shortage.shortageId,
        orderId: shortage.orderId || shortage.shortageId,
        name: productName,
        Nazwa: productName,
        Model: productName,
        SKU: skuCode,
        Wymiar: dimension,
        Sztuki: shortage.quantity || 1,
        'Do kogo': getProductAssigneeName(shortage.product),
        StatusCode: getStatusCode(shortage),
        Status: getStatusLabel(shortage),
        Kategoria: '',
        'Data dodania': shortage.timestamp || undefined,
        archivedAt: toLegacyDate(archivedAt),
        archivedAtTimestamp: archivedAt?.getTime?.(),
        date: toLegacyDate(archivedAt),
        createdBy: shortage.createdBy,
        createdByNick: shortage.createdByNick,
        department: shortage.department?.slug,
    };
}

function createArchiveService({
    db,
    getNicknameByIp,
    ordersBroadcast,
}) {
    const relationalOrdersService = createRelationalOrdersService({ db });
    const relationalBrakiShortagesService = createRelationalBrakiShortagesService({ db });

    function broadcastProgiBrakiArchiveRefresh() {
        ordersBroadcast.broadcastViewUpdate('braki-archive', 'braki_archive_orders', {
            type: 'archive_refresh_required',
            archiveTable: 'braki_archive_orders',
        });
    }

    async function listArchivedBrakiShortages({ department, archivedAtRange } = {}) {
        const shortages = await db.prisma.brakiShortage.findMany({
            where: {
                isArchived: true,
                archivedAt: archivedAtRange ? archivedAtRange : { not: null },
                ...(department && department !== 'all'
                    ? { department: { slug: department } }
                    : {}),
            },
            orderBy: [{ archivedAt: 'desc' }, { id: 'desc' }],
            include: {
                department: { select: { slug: true } },
                workflowStatus: true,
                product: {
                    select: {
                        skuCode: true,
                        model: true,
                        dimension: true,
                        assignedTo: { select: { username: true } },
                    },
                },
            },
        });

        return shortages.map(toLegacyBrakiArchiveOrder);
    }

    async function listArchivedWarehouseOrders({ department, archivedAtRange } = {}) {
        const orders = await db.prisma.warehouseOrder.findMany({
            where: {
                archivedAt: archivedAtRange ? archivedAtRange : { not: null },
                ...(department && department !== 'all'
                    ? { departmentOrders: { some: { department: { slug: department } } } }
                    : {}),
            },
            include: {
                workflowStatus: true,
                items: { include: { workflowStatus: true } },
            },
            orderBy: [{ archivedAt: 'desc' }, { id: 'desc' }],
        });

        return orders.map(toWarehouseArchiveHeader);
    }

    function getArchive(table, query, callback) {
        if (table === 'archive_orders') {
            listArchivedWarehouseOrders({
                department: query.department || query.dept,
                archivedAtRange: getArchiveDateRange(query),
            })
                .then((data) => {
                    const filteredData = filterArchiveByRange(data, query);
                    callback(
                        null,
                        query.headers === '1' ? getArchiveHeaders(filteredData) : filteredData,
                    );
                })
                .catch(callback);
            return;
        }

        callback(createServiceError('INVALID_TABLE'));
    }

    function appendArchive(table, archiveOrder, callback) {
        if (table === 'archive_orders') {
            relationalOrdersService
                .moveHeaderToArchive(archiveOrder, { department: archiveOrder?.department || archiveOrder?.dept })
                .then(() => {
                    ordersBroadcast.broadcastMessage({
                        type: 'archive_order_added',
                        archiveTable: table,
                        order: archiveOrder,
                    });
                    callback(null, { success: true, order: archiveOrder });
                })
                .catch((error) => callback(createServiceError('DATABASE', error)));
            return;
        }

        callback(createServiceError('INVALID_TABLE'));
    }

    function getBrakiArchive(table, query, filterByRange, callback) {
        if (table !== 'braki_archive_orders') {
            callback(createServiceError('INVALID_TABLE'));
            return;
        }

        listArchivedBrakiShortages({
            department: query.department || query.dept,
            archivedAtRange: filterByRange ? getArchiveDateRange(query) : null,
        })
            .then((data) => {
                callback(null, filterByRange ? filterArchiveByRange(data, query) : data);
            })
            .catch(callback);
    }

    function saveBrakiArchive(table, data, clientIp, broadcastPost, callback) {
        if (table !== 'braki_archive_orders') {
            callback(createServiceError('INVALID_TABLE'));
            return;
        }

        if (Array.isArray(data)) {
            data.forEach((order) => {
                if (order && !order.createdBy) {
                    order.createdBy = clientIp;
                    order.createdByNick = getNicknameByIp(clientIp);
                }
            });
        }

        const orders = Array.isArray(data) ? data : [];

        Promise.resolve()
            .then(async () => {
                const incomingIds = [];
                for (const order of orders) {
                    const saved = await relationalBrakiShortagesService.upsertShortageFromOrder({
                        departmentSlug: order.department || 'progi',
                        order,
                        source: 'braki-archive-save',
                        isArchived: true,
                    });
                    if (saved?.shortageId) incomingIds.push(saved.shortageId);
                }

                await db.prisma.brakiShortage.deleteMany({
                    where: {
                        isArchived: true,
                        shortageId: { notIn: incomingIds },
                    },
                });
            })
            .then(() => {
                if (broadcastPost) {
                    broadcastProgiBrakiArchiveRefresh();
                }
                callback(null);
            })
            .catch(callback);
    }

    return {
        appendArchive,
        getBrakiArchive,
        getArchive,
        saveBrakiArchive,
    };
}

module.exports = createArchiveService;
