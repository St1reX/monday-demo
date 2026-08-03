const {
    SHORTAGE_STATUS,
    WAREHOUSE_ORDER_ITEM_STATUS,
    WAREHOUSE_ORDER_STATUS,
    WAREHOUSE_ORDER_TYPE,
} = require('../../../shared/constants/statuses.constants');
const {
    STATUS_SCOPE,
    createWorkflowStatusesService,
    getStatusCode,
} = require('../../statuses/workflow-statuses.service');

function serviceError(status, message) {
    const error = new Error(message);
    error.status = status;
    return error;
}

function groupByDepartment(items) {
    return items.reduce((groups, item) => {
        const department = item.product?.department;
        if (!department) return groups;
        if (!groups.has(department.id)) {
            groups.set(department.id, {
                department,
                items: [],
            });
        }
        groups.get(department.id).items.push(item);
        return groups;
    }, new Map());
}

function serializeDepartmentOrder(order) {
    return {
        id: order.id,
        legacyId: order.legacyId,
        orderNumber: order.legacyId,
        name: order.name,
        company: order.company,
        department: order.department?.slug || null,
        itemCount: order.items?.length || 0,
    };
}

function normalizeOrderType(value) {
    return String(value || '').trim().toUpperCase() === WAREHOUSE_ORDER_TYPE.SMALL
        ? WAREHOUSE_ORDER_TYPE.SMALL
        : WAREHOUSE_ORDER_TYPE.BULK;
}

function isSmallWarehouseOrder(order) {
    return normalizeOrderType(order?.orderType) === WAREHOUSE_ORDER_TYPE.SMALL;
}

function createWarehouseOrderDistributionService({ db, ordersBroadcast }) {
    const workflowStatusesService = createWorkflowStatusesService({ db });

    async function loadExistingDepartmentOrders(tx, warehouseOrderId) {
        return tx.order.findMany({
            where: { sourceWarehouseOrderId: warehouseOrderId },
            include: {
                department: { select: { slug: true } },
                items: { select: { id: true } },
            },
            orderBy: [{ id: 'asc' }],
        });
    }

    async function markAsDistributed(tx, warehouseOrder) {
        const statusId = await workflowStatusesService.resolveStatusId(
            tx,
            STATUS_SCOPE.WAREHOUSE_ORDER,
            WAREHOUSE_ORDER_STATUS.IN_PRODUCTION_SHORTAGES,
        );
        return tx.warehouseOrder.update({
            where: { id: warehouseOrder.id },
            data: {
                statusId,
                distributedAt: warehouseOrder.distributedAt || new Date(),
            },
            include: { workflowStatus: true },
        });
    }

    async function createDepartmentOrders(tx, warehouseOrder) {
        const groups = groupByDepartment(
            warehouseOrder.items.filter((item) => getStatusCode(item) === WAREHOUSE_ORDER_ITEM_STATUS.NOT_COLLECTED),
        );
        const createdOrders = [];
        const laserStatusId = await workflowStatusesService.resolveStatusId(
            tx,
            STATUS_SCOPE.LASER,
            'LASER_WAITING',
        );
        const inProductionStatusId = await workflowStatusesService.resolveStatusId(
            tx,
            STATUS_SCOPE.WAREHOUSE_ITEM,
            WAREHOUSE_ORDER_ITEM_STATUS.IN_PRODUCTION,
        );

        for (const group of groups.values()) {
            const departmentOrderNumber = `${warehouseOrder.orderNumber}-${group.department.slug}`;
            const duplicateOrder = await tx.order.findUnique({
                where: {
                    legacyTab_legacyId_type: {
                        legacyTab: 'orders_list',
                        legacyId: departmentOrderNumber,
                        type: 'standard',
                    },
                },
                select: { id: true, sourceWarehouseOrderId: true },
            });
            if (duplicateOrder && duplicateOrder.sourceWarehouseOrderId !== warehouseOrder.id) {
                throw serviceError(409, `Department order already exists: ${departmentOrderNumber}`);
            }

            const order = await tx.order.create({
                data: {
                    legacyTab: 'orders_list',
                    legacyId: departmentOrderNumber,
                    departmentId: group.department.id,
                    sourceWarehouseOrderId: warehouseOrder.id,
                    type: 'standard',
                    name: departmentOrderNumber,
                    company: warehouseOrder.company,
                    isArchived: false,
                    dateTo: warehouseOrder.dateTo,
                    createdBy: warehouseOrder.createdBy,
                    items: {
                        create: group.items.map((item) => ({
                            productId: item.productId,
                            sourceWarehouseOrderItemId: item.id,
                            quantity: item.quantity,
                            statusId: null,
                            laserStatusId,
                            sortOrder: item.sortOrder,
                        })),
                    },
                },
                include: {
                    department: { select: { slug: true } },
                    items: { select: { id: true } },
                },
            });
            createdOrders.push(order);
        }

        await tx.warehouseOrderItem.updateMany({
            where: {
                warehouseOrderId: warehouseOrder.id,
                workflowStatus: { code: WAREHOUSE_ORDER_ITEM_STATUS.NOT_COLLECTED },
            },
            data: { statusId: inProductionStatusId },
        });

        return createdOrders;
    }

    async function createSmallOrderShortages(tx, warehouseOrder) {
        const todoStatusId = await workflowStatusesService.resolveStatusId(
            tx,
            STATUS_SCOPE.SHORTAGE,
            SHORTAGE_STATUS.TODO,
        );
        const inProductionStatusId = await workflowStatusesService.resolveStatusId(
            tx,
            STATUS_SCOPE.WAREHOUSE_ITEM,
            WAREHOUSE_ORDER_ITEM_STATUS.IN_PRODUCTION,
        );
        const items = warehouseOrder.items.filter(
            (item) => getStatusCode(item) === WAREHOUSE_ORDER_ITEM_STATUS.NOT_COLLECTED && item.product?.departmentId,
        );
        const shortages = [];

        for (const item of items) {
            const shortageId = `WO-SMALL-${warehouseOrder.id}-${item.id}`;
            const data = {
                departmentId: item.product.departmentId,
                productId: item.productId,
                sourceWarehouseOrderId: warehouseOrder.id,
                sourceWarehouseOrderItemId: item.id,
                shortageId,
                productName: item.product?.model || item.product?.skuCode || null,
                skuCode: item.product?.skuCode || null,
                quantity: item.quantity,
                reason: `${warehouseOrder.company || 'Brak firmy'} - małe zamówienie magazyn`,
                source: 'SmallWarehouseOrder',
                orderId: warehouseOrder.orderNumber,
                timestamp: new Date().toISOString(),
                createdBy: warehouseOrder.createdBy,
                statusId: todoStatusId,
                isArchived: false,
                archivedAt: null,
            };
            const shortage = await tx.brakiShortage.upsert({
                where: { sourceWarehouseOrderItemId: item.id },
                create: data,
                update: data,
            });
            shortages.push({
                ...shortage,
                department: item.product.department,
                warehouseOrderNumber: warehouseOrder.orderNumber,
            });
        }

        await tx.warehouseOrderItem.updateMany({
            where: {
                warehouseOrderId: warehouseOrder.id,
                workflowStatus: { code: WAREHOUSE_ORDER_ITEM_STATUS.NOT_COLLECTED },
            },
            data: { statusId: inProductionStatusId },
        });

        return shortages;
    }

    function broadcastDistribution(departmentOrders, sourceClientId = null) {
        if (!ordersBroadcast) return;

        departmentOrders.forEach((order) => {
            const department = order.department?.slug;
            if (!department) return;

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
        });
    }

    function broadcastWarehouseStatusChange(warehouseOrder, previousStatus, sourceClientId = null) {
        if (!ordersBroadcast || previousStatus === WAREHOUSE_ORDER_STATUS.IN_PRODUCTION_SHORTAGES) return;

        const smallOrder = isSmallWarehouseOrder(warehouseOrder);
        const payload = {
            type: 'warehouse_order_status_changed',
            department: 'magazyn',
            warehouseOrderId: warehouseOrder.id,
            previousStatus,
            status: WAREHOUSE_ORDER_STATUS.IN_PRODUCTION_SHORTAGES,
            statusLabel: 'W produkcji - braki',
            order: {
                id: warehouseOrder.id,
                name: warehouseOrder.orderNumber,
                orderNumber: warehouseOrder.orderNumber,
                company: warehouseOrder.company,
            },
            title: smallOrder ? 'Braki z małego zamówienia utworzone' : 'Zamówienie podzielone na działy',
            message: smallOrder
                ? `Braki z zamówienia ${warehouseOrder.orderNumber || warehouseOrder.id} zostały przekazane do zakładki braki.`
                : `Zamówienie ${warehouseOrder.orderNumber || warehouseOrder.id} zostało przekazane do działów.`,
            ...(sourceClientId ? { sourceClientId } : {}),
        };

        const options = sourceClientId ? { excludeClientId: sourceClientId } : {};
        ordersBroadcast.broadcastViewUpdate('warehouse-menu', 'all', payload, options);
        ordersBroadcast.broadcastViewUpdate('warehouse-order-detail', String(warehouseOrder.id), payload, options);
    }

    function broadcastSmallOrderShortages(shortages, sourceClientId = null) {
        if (!ordersBroadcast) return;
        const options = sourceClientId ? { excludeClientId: sourceClientId } : {};
        (Array.isArray(shortages) ? shortages : []).forEach((shortage) => {
            const department = shortage.department?.slug;
            if (!department || !shortage.shortageId) return;
            const tab = `braki_orders_${department}`;
            const order = {
                id: shortage.shortageId,
                SKU: shortage.skuCode || '',
                Nazwa: shortage.productName || shortage.skuCode || '',
                Sztuki: shortage.quantity || 1,
                Status: 'Do zrobienia',
                StatusCode: SHORTAGE_STATUS.TODO,
                timestamp: shortage.timestamp || new Date().toISOString(),
                sourceWarehouseOrderId: shortage.sourceWarehouseOrderId || null,
                sourceWarehouseOrderItemId: shortage.sourceWarehouseOrderItemId || null,
                warehouseOrderNumber: shortage.warehouseOrderNumber || '',
            };
            const payload = {
                type: 'delta_update',
                action: 'order_added',
                department,
                tab,
                orderId: shortage.shortageId,
                order,
                timestamp: Date.now(),
                ...(sourceClientId ? { sourceClientId } : {}),
            };
            ordersBroadcast.broadcastViewUpdate(`${department}-braki`, tab, payload, options);
            ordersBroadcast.broadcastViewUpdate('all-braki', 'all', payload, options);
            ordersBroadcast.broadcastDepartmentNotification({
                type: 'new_braki_product',
                department,
                title: 'Zamówienie magazynowe przesłało braki',
                message: `Zamówienie magazynowe ${shortage.warehouseOrderNumber || shortage.sourceWarehouseOrderId || ''} przesłało brak do uzupełnienia.`,
                product: order,
                ...(sourceClientId ? { sourceClientId } : {}),
            });
        });
    }

    async function distribute(warehouseOrderId, { sourceClientId = null } = {}) {
        const parsedOrderId = Number.parseInt(warehouseOrderId, 10);
        if (!Number.isFinite(parsedOrderId)) throw serviceError(400, 'Invalid warehouse order id');

        const result = await db.prisma.$transaction(async (tx) => {
            const warehouseOrder = await tx.warehouseOrder.findUnique({
                where: { id: parsedOrderId },
                include: {
                    workflowStatus: true,
                    items: {
                        include: {
                            workflowStatus: true,
                            product: {
                                include: { department: { select: { id: true, slug: true } } },
                            },
                        },
                        orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
                    },
                },
            });

            if (!warehouseOrder) throw serviceError(404, 'Warehouse order not found');
            if (getStatusCode(warehouseOrder) === WAREHOUSE_ORDER_STATUS.SHIPPED) {
                throw serviceError(409, 'Shipped warehouse order cannot be distributed');
            }

            const existingDepartmentOrders = await loadExistingDepartmentOrders(tx, warehouseOrder.id);
            const previousStatus = getStatusCode(warehouseOrder);
            if (warehouseOrder.distributedAt || existingDepartmentOrders.length > 0) {
                const updatedWarehouseOrder = warehouseOrder.distributedAt
                    && previousStatus === WAREHOUSE_ORDER_STATUS.IN_PRODUCTION_SHORTAGES
                    ? warehouseOrder
                    : await markAsDistributed(tx, warehouseOrder);
                return {
                    warehouseOrder: updatedWarehouseOrder,
                    departmentOrders: existingDepartmentOrders,
                    created: false,
                    previousStatus,
                };
            }

            if (isSmallWarehouseOrder(warehouseOrder)) {
                const shortages = await createSmallOrderShortages(tx, warehouseOrder);
                const updatedWarehouseOrder = await markAsDistributed(tx, warehouseOrder);
                return {
                    warehouseOrder: updatedWarehouseOrder,
                    departmentOrders: [],
                    shortages,
                    created: shortages.length > 0,
                    previousStatus,
                };
            }

            const departmentOrders = await createDepartmentOrders(tx, warehouseOrder);
            const updatedWarehouseOrder = await markAsDistributed(tx, warehouseOrder);

            return {
                warehouseOrder: updatedWarehouseOrder,
                departmentOrders,
                created: true,
                previousStatus,
            };
        });

        if (result.created && result.departmentOrders.length)
            broadcastDistribution(result.departmentOrders, sourceClientId);
        if (result.created && result.shortages?.length) {
            broadcastSmallOrderShortages(result.shortages, sourceClientId);
        }
        broadcastWarehouseStatusChange(result.warehouseOrder, result.previousStatus, sourceClientId);

        return {
            warehouseOrderId: result.warehouseOrder.id,
            status: getStatusCode(result.warehouseOrder),
            distributedAt: result.warehouseOrder.distributedAt,
            created: result.created,
            shortagesCreated: result.shortages?.length || 0,
            departmentOrders: result.departmentOrders.map(serializeDepartmentOrder),
        };
    }

    return { distribute };
}

module.exports = createWarehouseOrderDistributionService;
