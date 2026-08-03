const {
    ORDER_ITEM_STATUS,
    SHORTAGE_STATUS,
} = require('../../../shared/constants/statuses.constants');
const {
    STATUS_SCOPE,
    createWorkflowStatusesService,
    getStatusCode,
    getStatusLabel,
} = require('../../statuses/workflow-statuses.service');

const DEFAULT_LASER_STATUS_CODE = 'LASER_WAITING';
const LASER_CUT_STATUS_CODE = 'LASER_CUT';

const DEPARTMENT_LASER_STATUS_MAP = Object.freeze({
    progi: {
        LASER_IN_PROGRESS: ORDER_ITEM_STATUS.CUTTING_IN_PROGRESS,
        LASER_CUT: ORDER_ITEM_STATUS.CUT,
    },
    blotniki: {
        LASER_IN_PROGRESS: ORDER_ITEM_STATUS.CUTTING_IN_PROGRESS,
        LASER_CUT: ORDER_ITEM_STATUS.LASER_CUT,
    },
    ss: {
        LASER_IN_PROGRESS: ORDER_ITEM_STATUS.CUTTING_IN_PROGRESS,
        LASER_CUT: ORDER_ITEM_STATUS.LASER_CUT,
    },
    opaski: {
        LASER_IN_PROGRESS: ORDER_ITEM_STATUS.CUTTING_IN_PROGRESS,
        LASER_CUT: ORDER_ITEM_STATUS.LASER_CUT,
    },
});

const LASER_SHORTAGE_STATUS_MAP = Object.freeze({
    LASER_WAITING: SHORTAGE_STATUS.TODO,
    LASER_IN_PROGRESS: SHORTAGE_STATUS.PROMISED,
    LASER_CUT: SHORTAGE_STATUS.CUT,
});

function createServiceError(code, cause) {
    const error = new Error(code);
    error.code = code;
    error.cause = cause;
    return error;
}

function toLegacyDate(value) {
    if (!value) return '';
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? '' : date.toISOString().split('T')[0];
}

function toLegacyDateTime(value) {
    if (!value) return '';
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? '' : date.toISOString();
}

function getLaserStatusCode(item) {
    return item?.laserWorkflowStatus?.code || DEFAULT_LASER_STATUS_CODE;
}

function getLaserStatusLabel(item) {
    return item?.laserWorkflowStatus?.label || getLaserStatusCode(item);
}

function getDepartmentSlug(item) {
    return item.order?.department?.slug || '';
}

function getWarehouseOrder(item) {
    return item.sourceWarehouseOrderItem?.warehouseOrder || item.order?.sourceWarehouseOrder || null;
}

function getWarehouseOrderUrl(warehouseOrder) {
    return warehouseOrder?.id ? `/dzialy/magazyn/warehouse-order-detail.html?id=${encodeURIComponent(warehouseOrder.id)}` : '';
}

function getDepartmentOrderUrl(item) {
    const department = getDepartmentSlug(item);
    const legacyId = item.order?.legacyId || item.order?.legacyTab || '';
    if (!department || !legacyId) return '';
    return `/dzialy/${encodeURIComponent(department)}/order.html?tab=${encodeURIComponent(legacyId)}&highlight=${encodeURIComponent(item.id)}`;
}

function serializeOrderItem(item) {
    const product = item.product || {};
    const warehouseOrder = getWarehouseOrder(item);
    const department = item.order?.department || {};
    const laserStatus = getLaserStatusCode(item);
    const departmentStatus = getStatusCode(item);

    return {
        id: item.id,
        order_id: item.order?.legacyId || String(item.orderId),
        name: product.model || '',
        Nazwa: product.model || '',
        Model: product.model || '',
        SKU: product.skuCode || '',
        Kod: product.skuCode || '',
        Wymiar: product.dimension || '',
        dimension: product.dimension || '',
        'Ilość': item.quantity || 0,
        quantity: item.quantity || 0,
        Laser: item.laser?.name || '',
        LaserStatusCode: laserStatus,
        LaserStatus: getLaserStatusLabel(item),
        StatusCode: departmentStatus,
        Status: getStatusLabel(item),
        DepartmentStatusCode: departmentStatus,
        DepartmentStatus: getStatusLabel(item),
        cut_date: toLegacyDateTime(item.cutAt),
        cutAt: toLegacyDateTime(item.cutAt),
        _table: 'orders',
        _tab: item.order?.legacyId || item.order?.legacyTab || '',
        _dept: department.slug || '',
        _departmentName: department.name || department.slug || '',
        _departmentOrderUrl: getDepartmentOrderUrl(item),
        _warehouseOrderId: warehouseOrder?.id || null,
        _warehouseOrderNumber: warehouseOrder?.orderNumber || '',
        _warehouseOrderCompany: warehouseOrder?.company || item.order?.company || '',
        _warehouseOrderDateTo: toLegacyDate(warehouseOrder?.dateTo || item.order?.dateTo),
        _warehouseOrderUrl: getWarehouseOrderUrl(warehouseOrder),
        _groupKey: warehouseOrder?.id ? `warehouse:${warehouseOrder.id}` : `department:${item.orderId}`,
        _groupLabel: warehouseOrder?.orderNumber || item.order?.legacyId || item.order?.name || `Zamówienie #${item.orderId}`,
        _type: warehouseOrder ? 'warehouse' : 'department',
    };
}

function getShortageLaserStatus(shortage) {
    const status = getStatusCode(shortage);
    if (status === SHORTAGE_STATUS.CUT || status === SHORTAGE_STATUS.DONE) return LASER_CUT_STATUS_CODE;
    if (status === SHORTAGE_STATUS.PROMISED) return 'LASER_IN_PROGRESS';
    return DEFAULT_LASER_STATUS_CODE;
}

function serializeShortage(shortage) {
    const department = shortage.department || {};
    const product = shortage.product || {};
    const laserStatus = getShortageLaserStatus(shortage);

    return {
        id: shortage.id,
        order_id: shortage.orderId || shortage.shortageId || String(shortage.id),
        name: shortage.productName || product.model || '',
        Nazwa: shortage.productName || product.model || '',
        Model: shortage.productName || product.model || '',
        SKU: shortage.skuCode || product.skuCode || '',
        Kod: shortage.skuCode || product.skuCode || '',
        Wymiar: shortage.dimension || product.dimension || '',
        dimension: shortage.dimension || product.dimension || '',
        'Ilość': shortage.quantity || 0,
        quantity: shortage.quantity || 0,
        Laser: shortage.laser?.name || '',
        LaserStatusCode: laserStatus,
        LaserStatus: laserStatus,
        StatusCode: getStatusCode(shortage),
        Status: getStatusLabel(shortage),
        DepartmentStatusCode: getStatusCode(shortage),
        DepartmentStatus: getStatusLabel(shortage),
        cut_date: toLegacyDateTime(shortage.cutAt || shortage.finishedAt),
        cutAt: toLegacyDateTime(shortage.cutAt || shortage.finishedAt),
        _table: 'braki',
        _tab: `braki_orders_${department.slug || ''}`,
        _dept: department.slug || '',
        _departmentName: department.name || department.slug || '',
        _departmentOrderUrl: department.slug
            ? `/dzialy/${encodeURIComponent(department.slug)}/braki.html?highlight=${encodeURIComponent(shortage.shortageId || shortage.id)}`
            : '',
        _warehouseOrderId: null,
        _warehouseOrderNumber: '',
        _warehouseOrderCompany: '',
        _warehouseOrderDateTo: '',
        _warehouseOrderUrl: '',
        _groupKey: `shortage:${shortage.orderId || shortage.shortageId || shortage.id}`,
        _groupLabel: shortage.orderId || shortage.shortageId || 'Braki',
        _type: 'shortage',
    };
}

function createLaserService({ db, ordersBroadcast }) {
    const workflowStatusesService = createWorkflowStatusesService({ db });

    function getCutAtUpdate(laserStatusCode) {
        return laserStatusCode === LASER_CUT_STATUS_CODE ? { cutAt: new Date() } : {};
    }

    function broadcastStatusChange({ item, laserStatus, serverTimestamp }) {
        if (!ordersBroadcast || !item) return;

        const department = getDepartmentSlug(item);
        const tab = item.order?.legacyId || item.order?.legacyTab || '';
        const orderId = String(item.id);

        if (department && tab) {
            const page = `${department}-index`;
            ordersBroadcast.broadcastViewUpdate(page, tab, {
                type: 'order_data_changed',
                page,
                tab,
                orderId,
                field: 'Status',
                modifiedBy: 'Laser',
                serverTimestamp,
            });

            ordersBroadcast.broadcastMessage({
                type: 'statusUpdate',
                tab,
                orderId,
                value: item.workflowStatus?.code || '',
                timestamp: serverTimestamp,
            });
        }

        ordersBroadcast.broadcastViewUpdate('laser', 'all', {
            type: 'laser_order_status_changed',
            tab,
            orderId,
            laserStatus,
            timestamp: serverTimestamp,
            order: serializeOrderItem(item),
        });
    }

    function getLasers(callback) {
        db.prisma.laser
            .findMany({
                where: { active: true },
                orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
            })
            .then((lasers) => callback(null, lasers))
            .catch(callback);
    }

    function orderItemInclude() {
        return {
            laser: true,
            workflowStatus: true,
            laserWorkflowStatus: true,
            product: true,
            sourceWarehouseOrderItem: {
                include: {
                    warehouseOrder: true,
                },
            },
            order: {
                include: {
                    department: true,
                    sourceWarehouseOrder: true,
                },
            },
        };
    }

    async function listLaserOrderItems(laserType) {
        const items = await db.prisma.orderItem.findMany({
                where: {
                    laser: { name: laserType },
                    cutAt: null,
                    OR: [
                        { workflowStatus: { is: null } },
                        { workflowStatus: { is: { isTerminal: false } } },
                    ],
                    order: { isArchived: false },
                },
                include: orderItemInclude(),
                orderBy: [
                    { orderId: 'desc' },
                    { sortOrder: 'asc' },
                    { id: 'asc' },
                ],
            });

        return items.map(serializeOrderItem);
    }

    async function listLaserShortages(laserType) {
        const shortages = await db.prisma.brakiShortage.findMany({
            where: {
                laser: { name: laserType },
                isArchived: false,
                cutAt: null,
                finishedAt: null,
                workflowStatus: {
                    is: {
                        scope: STATUS_SCOPE.SHORTAGE,
                        active: true,
                        code: { notIn: [SHORTAGE_STATUS.CUT, SHORTAGE_STATUS.DONE, SHORTAGE_STATUS.ARCHIVED] },
                    },
                },
            },
            include: {
                department: true,
                product: true,
                laser: true,
                workflowStatus: true,
            },
            orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
        });

        return shortages.map(serializeShortage);
    }

    function getLaserOrders(laserType, callback) {
        Promise.all([
            listLaserOrderItems(laserType),
            listLaserShortages(laserType),
        ])
            .then(([orders, shortages]) => callback([...orders, ...shortages]))
            .catch((error) => {
                console.error('[LASER API] Error fetching laser orders:', error);
                callback([]);
            });
    }

    async function resolveDepartmentStatusId(tx, item, laserStatusCode) {
        const departmentSlug = getDepartmentSlug(item);
        const departmentStatus = DEPARTMENT_LASER_STATUS_MAP[departmentSlug]?.[laserStatusCode];
        if (!departmentStatus) return null;
        return workflowStatusesService.resolveStatusId(
            tx,
            STATUS_SCOPE.DEPARTMENT_ITEM,
            departmentStatus,
            { departmentSlug },
        );
    }

    async function updateShortageLaserStatus(tx, shortageId, laserStatus) {
        const shortageStatusCode = LASER_SHORTAGE_STATUS_MAP[laserStatus.code] || SHORTAGE_STATUS.TODO;
        const shortage = await tx.brakiShortage.findUnique({
            where: { id: shortageId },
            include: {
                department: true,
                product: true,
                laser: true,
                workflowStatus: true,
            },
        });
        if (!shortage) throw createServiceError('NOT_FOUND');

        const statusId = await workflowStatusesService.resolveStatusId(
            tx,
            STATUS_SCOPE.SHORTAGE,
            shortageStatusCode,
            { departmentSlug: shortage.department?.slug },
        );
        const now = new Date();
        return tx.brakiShortage.update({
            where: { id: shortageId },
            data: {
                statusId,
                ...(laserStatus.code === LASER_CUT_STATUS_CODE ? { cutAt: now, finishedAt: now } : {}),
                updatedAt: now,
            },
            include: {
                department: true,
                product: true,
                laser: true,
                workflowStatus: true,
            },
        });
    }

    function updateLaserStatus({ id, table, newStatus }, callback) {
        const parsedId = Number.parseInt(id, 10);
        if (!Number.isInteger(parsedId)) return callback(createServiceError('NOT_FOUND'));

        db.prisma
            .$transaction(async (tx) => {
                const laserStatus = await workflowStatusesService.resolveStatus(
                    tx,
                    STATUS_SCOPE.LASER,
                    newStatus,
                );
                if (table === 'braki') {
                    const updatedShortage = await updateShortageLaserStatus(tx, parsedId, laserStatus);
                    return {
                        oldStatus: getShortageLaserStatus(updatedShortage),
                        updatedShortage,
                        laserStatus,
                        serverTimestamp: Date.now(),
                    };
                }

                const item = await tx.orderItem.findUnique({
                    where: { id: parsedId },
                    include: orderItemInclude(),
                });
                if (!item) throw createServiceError('NOT_FOUND');

                const statusId = await resolveDepartmentStatusId(tx, item, laserStatus.code);
                const serverTimestamp = Date.now();
                const updatedItem = await tx.orderItem.update({
                    where: { id: parsedId },
                    data: {
                        laserStatusId: laserStatus.id,
                        ...(statusId ? { statusId } : {}),
                        ...getCutAtUpdate(laserStatus.code),
                        updatedAt: new Date(serverTimestamp),
                    },
                    include: orderItemInclude(),
                });

                return {
                    oldStatus: getLaserStatusCode(item),
                    updatedItem,
                    serverTimestamp,
                };
            })
            .then(({ oldStatus, updatedItem, updatedShortage, laserStatus, serverTimestamp }) => {
                if (updatedItem) {
                    laserStatus = updatedItem.laserWorkflowStatus;
                    broadcastStatusChange({
                        item: updatedItem,
                        laserStatus: laserStatus.code,
                        serverTimestamp,
                    });
                } else if (ordersBroadcast) {
                    ordersBroadcast.broadcastViewUpdate('laser', 'all', {
                        type: 'laser_order_status_changed',
                        tab: updatedShortage?._tab || '',
                        orderId: updatedShortage?.id,
                        laserStatus: laserStatus.code,
                        timestamp: serverTimestamp,
                        order: updatedShortage ? serializeShortage(updatedShortage) : null,
                    });
                }

                callback(null, {
                    success: true,
                    oldStatus,
                    newStatus: laserStatus.code,
                    statusLabel: laserStatus.label,
                    serverTimestamp,
                    movedToHistory: Boolean(laserStatus.isTerminal),
                    order: updatedItem ? serializeOrderItem(updatedItem) : serializeShortage(updatedShortage),
                });
            })
            .catch((error) => {
                const code = error.status === 400 ? 'INVALID_STATUS' : 'SAVE';
                callback(error.code ? error : createServiceError(code, error));
            });
    }

    async function listLaserShortageHistory(laserType, cutoffDate) {
        const shortages = await db.prisma.brakiShortage.findMany({
            where: {
                ...(laserType ? { laser: { name: laserType } } : {}),
                OR: [
                    { cutAt: { gte: cutoffDate } },
                    { finishedAt: { gte: cutoffDate } },
                ],
            },
            include: {
                department: true,
                product: true,
                laser: true,
                workflowStatus: true,
            },
            orderBy: [{ cutAt: 'desc' }, { finishedAt: 'desc' }, { id: 'desc' }],
        });

        return shortages.map((shortage) => ({
            ...serializeShortage(shortage),
            department: shortage.department?.slug || '',
            laser_type: shortage.laser?.name || '',
            cut_date: (shortage.cutAt || shortage.finishedAt)?.toISOString(),
            created_at: shortage.cutAt || shortage.finishedAt,
        }));
    }

    function getLaserHistory(laserType, days, callback) {
        const cutoffDate = new Date();
        cutoffDate.setDate(cutoffDate.getDate() - days);

        Promise.all([
            db.prisma.orderItem.findMany({
                where: {
                    laserId: { not: null },
                    cutAt: { gte: cutoffDate },
                    ...(laserType ? { laser: { name: laserType } } : {}),
                },
                include: orderItemInclude(),
                orderBy: { cutAt: 'desc' },
            }),
            listLaserShortageHistory(laserType, cutoffDate),
        ])
            .then(([items, shortageHistory]) => [
                ...items.map((item) => ({
                    ...serializeOrderItem(item),
                    department: getDepartmentSlug(item),
                    laser_type: item.laser?.name || '',
                    cut_date: item.cutAt?.toISOString(),
                    created_at: item.cutAt,
                })),
                ...shortageHistory,
            ])
            .then((history) => callback(null, history))
            .catch(callback);
    }

    return {
        getLaserHistory,
        getLaserStatuses: () => workflowStatusesService.listStatuses({ scope: STATUS_SCOPE.LASER }),
        getLasers,
        getLaserOrders,
        updateLaserStatus,
    };
}

module.exports = createLaserService;
