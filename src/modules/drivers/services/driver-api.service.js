const {
    DEPARTMENT_ORDER_STATUS,
    ORDER_ITEM_STATUS,
    PALLET_STATUS,
    WAREHOUSE_ORDER_ITEM_STATUS,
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

function requireUserId(value) {
    const userId = Number(value);
    if (!Number.isFinite(userId) || userId <= 0) {
        throw serviceError(401, 'Logged in driver user is required');
    }
    return userId;
}

const DEPARTMENT_READY_ITEM_STATUS = Object.freeze({
    blotniki: ORDER_ITEM_STATUS.PACKED,
    opaski: ORDER_ITEM_STATUS.DONE,
    progi: ORDER_ITEM_STATUS.DONE,
    ss: ORDER_ITEM_STATUS.PACKED,
});

function getReadyItemStatusForDepartment(departmentSlug) {
    return DEPARTMENT_READY_ITEM_STATUS[departmentSlug] || ORDER_ITEM_STATUS.DONE;
}

function serializeProduct(product) {
    if (!product) return null;
    return {
        id: product.id,
        sku: product.skuCode,
        model: product.model,
        dimension: product.dimension || null,
        warehousePosition: product.warehousePosition || null,
        department: product.department?.slug || null,
        departmentName: product.department?.name || product.department?.slug || null,
        weightKg: product.weightKg === null || product.weightKg === undefined ? null : Number(product.weightKg),
    };
}

function serializePalletItem(item) {
    const isWarehouseItem = Boolean(item.warehouseOrderId);
    const product = serializeProduct(item.product);
    return {
        id: item.id,
        sourceType: isWarehouseItem ? 'warehouse' : 'department',
        orderId: item.orderId || null,
        orderNumber: item.order?.legacyId || item.warehouseOrder?.orderNumber || null,
        warehouseOrderId: item.warehouseOrderId || item.order?.sourceWarehouseOrderId || null,
        productId: item.productId || null,
        product,
        sku: product?.sku || null,
        model: product?.model || null,
        quantity: item.quantity || 0,
        status: getStatusCode(item),
        statusLabel: getStatusLabel(item),
        department: isWarehouseItem
            ? product?.department || null
            : item.order?.department?.slug || null,
        departmentName: isWarehouseItem
            ? product?.departmentName || null
            : item.order?.department?.name || item.order?.department?.slug || null,
    };
}

function palletBaseWeight(type) {
    return type === 'Skrzynia' ? 65 : 25;
}

function serializePallet(pallet, { includeItems = false } = {}) {
    const items = [
        ...toArray(pallet.warehouseItems).map(serializePalletItem),
        ...toArray(pallet.items).map(serializePalletItem),
    ];
    const productsWeightKg = items.reduce((sum, item) => {
        const quantity = Number(item.quantity || 0);
        const weight = Number(item.product?.weightKg || 0);
        return sum + (Number.isFinite(quantity * weight) ? quantity * weight : 0);
    }, 0);
    const manualWeightKg = pallet.manualWeightKg === null || pallet.manualWeightKg === undefined
        ? null
        : Number(pallet.manualWeightKg);
    const extraWeightKg = Number(pallet.extraWeight || 0);
    const baseWeightKg = palletBaseWeight(pallet.type);
    const totalWeightKg = Number.isFinite(manualWeightKg)
        ? manualWeightKg
        : baseWeightKg + productsWeightKg + extraWeightKg;

    return {
        id: pallet.id,
        warehouseOrderId: pallet.warehouseOrderId || null,
        warehouseOrderNumber: pallet.warehouseOrder?.orderNumber || null,
        company: pallet.warehouseOrder?.company || null,
        dateTo: pallet.warehouseOrder?.dateTo || null,
        ownerDepartmentId: pallet.ownerDepartmentId || null,
        ownerDepartment: pallet.ownerDepartment?.slug || null,
        ownerDepartmentName: pallet.ownerDepartment?.name || null,
        owner: pallet.ownerUser?.username || null,
        name: pallet.name,
        type: pallet.type || '',
        status: getStatusCode(pallet) || PALLET_STATUS.IN_PROGRESS,
        statusLabel: getStatusLabel(pallet) || '',
        statusColor: pallet.workflowStatus?.color || '',
        ready: Boolean(pallet.ready),
        locked: (getStatusCode(pallet) || PALLET_STATUS.IN_PROGRESS) !== PALLET_STATUS.IN_PROGRESS,
        readyForTransportAt: pallet.readyForTransportAt || null,
        pickedUpAt: pallet.pickedUpAt || null,
        deliveredAt: pallet.deliveredAt || null,
        pickedUpBy: pallet.pickedUpBy?.username || null,
        deliveredBy: pallet.deliveredBy?.username || null,
        finishedAt: pallet.finishedAt || null,
        updatedAt: pallet.updatedAt || null,
        summary: {
            itemCount: items.length,
            quantity: items.reduce((sum, item) => sum + (item.quantity || 0), 0),
            baseWeightKg,
            productsWeightKg,
            extraWeightKg,
            manualWeightKg,
            totalWeightKg,
            isManualWeight: Number.isFinite(manualWeightKg),
        },
        ...(includeItems ? { items } : {}),
    };
}

function createDriverApiService({ db, ordersBroadcast, warehouseBroadcast }) {
    const workflowStatusesService = createWorkflowStatusesService({ db });

    async function resolvePalletStatusId(tx, status) {
        return workflowStatusesService.resolveStatusId(tx, STATUS_SCOPE.PALLET, status);
    }

    function palletInclude() {
        return {
            workflowStatus: true,
            ownerDepartment: { select: { id: true, slug: true, name: true } },
            ownerUser: { select: { id: true, username: true } },
            pickedUpBy: { select: { id: true, username: true } },
            deliveredBy: { select: { id: true, username: true } },
            warehouseOrder: { select: { id: true, orderNumber: true, company: true, dateTo: true } },
            warehouseItems: {
                include: {
                    workflowStatus: true,
                    product: { include: { department: { select: { slug: true, name: true } } } },
                    warehouseOrder: { select: { orderNumber: true } },
                },
                orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
            },
            items: {
                include: {
                    workflowStatus: true,
                    product: { include: { department: { select: { slug: true, name: true } } } },
                    order: {
                        include: {
                            department: { select: { slug: true, name: true } },
                        },
                    },
                },
                orderBy: [{ orderId: 'asc' }, { sortOrder: 'asc' }, { id: 'asc' }],
            },
        };
    }

    async function loadPalletOrThrow(tx, palletId) {
        const parsedPalletId = Number.parseInt(palletId, 10);
        if (!Number.isFinite(parsedPalletId)) throw serviceError(400, 'Invalid pallet id');
        const pallet = await tx.pallet.findUnique({
            where: { id: parsedPalletId },
            include: palletInclude(),
        });
        if (!pallet) throw serviceError(404, 'Pallet not found');
        return pallet;
    }

    function broadcastPalletChange(pallet, type, extra = {}) {
        const payload = {
            type,
            warehouseOrderId: pallet.warehouseOrderId || null,
            palletId: pallet.id,
            palletName: pallet.name,
            status: getStatusCode(pallet),
            statusLabel: getStatusLabel(pallet),
            pallet: serializePallet(pallet),
            ...extra,
        };

        warehouseBroadcast?.broadcastDriverUpdate?.(payload);
        if (pallet.warehouseOrderId) {
            ordersBroadcast?.broadcastViewUpdate('warehouse-menu', 'all', payload);
            ordersBroadcast?.broadcastViewUpdate('warehouse-order-detail', String(pallet.warehouseOrderId), payload);
            ordersBroadcast?.broadcastViewUpdate('warehouse-pallets', String(pallet.warehouseOrderId), payload);
        }
    }

    async function listActiveJobs() {
        const pallets = await db.prisma.pallet.findMany({
            where: {
                workflowStatus: {
                    code: { in: [PALLET_STATUS.WAITING_FOR_DRIVER_PICKUP, PALLET_STATUS.PICKED_UP_BY_DRIVER] },
                },
            },
            include: palletInclude(),
            orderBy: [{ finishedAt: 'asc' }, { sortOrder: 'asc' }, { id: 'asc' }],
        });
        return {
            jobs: pallets.map((pallet) => serializePallet(pallet)),
        };
    }

    async function getPalletDetails(palletId) {
        const pallet = await loadPalletOrThrow(db.prisma, palletId);
        return serializePallet(pallet, { includeItems: true });
    }

    function relatedDepartmentOrderIds(pallet) {
        return [
            ...new Set([
                ...toArray(pallet.items).map((item) => item.orderId).filter(Boolean),
            ]),
        ];
    }

    async function autoMarkDeliveredOrders(tx, pallet) {
        const orderIds = relatedDepartmentOrderIds(pallet);
        if (!orderIds.length) return [];

        const sentStatusId = await workflowStatusesService.resolveStatusId(
            tx,
            STATUS_SCOPE.DEPARTMENT_ORDER,
            DEPARTMENT_ORDER_STATUS.SENT_TO_WAREHOUSE,
        );
        const productionReadyStatusId = await workflowStatusesService.resolveStatusId(
            tx,
            STATUS_SCOPE.WAREHOUSE_ITEM,
            WAREHOUSE_ORDER_ITEM_STATUS.PRODUCTION_READY,
        );
        const orders = await tx.order.findMany({
            where: { id: { in: orderIds }, isArchived: false },
            include: {
                workflowStatus: true,
                department: { select: { id: true, slug: true, name: true } },
                items: {
                    include: {
                        workflowStatus: true,
                        product: { select: { skuCode: true, model: true } },
                    },
                },
                palletAssignments: {
                    include: {
                        pallet: { include: { workflowStatus: true } },
                    },
                },
            },
        });

        const readyOrders = [];
        for (const order of orders) {
            if (getStatusCode(order) === DEPARTMENT_ORDER_STATUS.SENT_TO_WAREHOUSE) continue;

            const departmentSlug = order.department?.slug || 'progi';
            const requiredStatus = getReadyItemStatusForDepartment(departmentSlug);
            const allItemsReady = toArray(order.items).every(
                (item) => getStatusCode(item) === requiredStatus && item.finishedAt && item.palletId,
            );
            const pallets = toArray(order.palletAssignments)
                .map((assignment) => assignment.pallet)
                .filter((entry) => entry && Number(entry.ownerDepartmentId) === Number(order.departmentId));
            const allPalletsDelivered = pallets.length > 0
                && pallets.every((entry) => getStatusCode(entry) === PALLET_STATUS.DELIVERED_BY_DRIVER);

            if (!allItemsReady || !allPalletsDelivered) continue;

            await tx.order.update({
                where: { id: order.id },
                data: { statusId: sentStatusId },
            });

            const sourceItemIds = toArray(order.items)
                .map((item) => item.sourceWarehouseOrderItemId)
                .filter((id) => Number.isInteger(id));
            if (sourceItemIds.length) {
                await tx.warehouseOrderItem.updateMany({
                    where: { id: { in: sourceItemIds } },
                    data: { statusId: productionReadyStatusId },
                });
            }

            readyOrders.push(order);
        }

        return readyOrders;
    }

    function broadcastAutoReadyOrders(orders) {
        toArray(orders).forEach((order) => {
            const department = order.department?.slug || 'progi';
            const payload = {
                type: 'department_order_ready',
                department,
                orderId: order.legacyId,
                warehouseOrderId: order.sourceWarehouseOrderId || null,
                auto: true,
                reason: 'all_driver_pallets_delivered',
            };
            ordersBroadcast?.broadcastDepartmentMenuUpdate(department, payload);
            ordersBroadcast?.broadcastViewUpdate('warehouse-menu', 'all', payload);
            if (order.sourceWarehouseOrderId) {
                ordersBroadcast?.broadcastViewUpdate(
                    'warehouse-order-detail',
                    String(order.sourceWarehouseOrderId),
                    payload,
                );
            }
        });
    }

    async function updatePalletStatus(palletId, status, { expectedStatuses = [], userId = null } = {}) {
        const actorUserId = requireUserId(userId);
        const statusId = await resolvePalletStatusId(db.prisma, status);
        const result = await db.prisma.$transaction(async (tx) => {
            const existing = await loadPalletOrThrow(tx, palletId);
            const existingStatus = getStatusCode(existing);
            if (existingStatus === status) return { pallet: existing, autoReadyOrders: [] };
            if (expectedStatuses.length && !expectedStatuses.includes(existingStatus)) {
                throw serviceError(409, 'Pallet has invalid status for this action', {
                    palletId: existing.id,
                    currentStatus: existingStatus,
                    expectedStatuses,
                });
            }

            const now = new Date();
            const updated = await tx.pallet.update({
                where: { id: existing.id },
                data: {
                    statusId,
                    ready: status !== PALLET_STATUS.IN_PROGRESS,
                    readyForTransportAt: status === PALLET_STATUS.IN_PROGRESS
                        ? null
                        : (existing.readyForTransportAt || now),
                    ...(status === PALLET_STATUS.PICKED_UP_BY_DRIVER
                        ? {
                            pickedUpById: actorUserId,
                            pickedUpAt: now,
                        }
                        : {}),
                    ...(status === PALLET_STATUS.DELIVERED_BY_DRIVER
                        ? {
                            deliveredById: actorUserId,
                            deliveredAt: now,
                            pickedUpById: existing.pickedUpById || actorUserId,
                            pickedUpAt: existing.pickedUpAt || now,
                        }
                        : {}),
                    finishedAt: status === PALLET_STATUS.IN_PROGRESS ? null : now,
                },
                include: palletInclude(),
            });
            const autoReadyOrders = status === PALLET_STATUS.DELIVERED_BY_DRIVER
                ? await autoMarkDeliveredOrders(tx, updated)
                : [];
            return { pallet: updated, autoReadyOrders };
        });

        const eventType = status === PALLET_STATUS.PICKED_UP_BY_DRIVER
            ? 'driver_pallet_picked_up'
            : 'driver_pallet_delivered';
        broadcastPalletChange(result.pallet, eventType, {
            autoReadyOrders: result.autoReadyOrders.map((order) => ({
                id: order.id,
                orderNumber: order.legacyId,
                department: order.department?.slug || null,
                warehouseOrderId: order.sourceWarehouseOrderId || null,
            })),
        });
        broadcastAutoReadyOrders(result.autoReadyOrders);

        return {
            pallet: serializePallet(result.pallet, { includeItems: true }),
            autoReadyOrders: result.autoReadyOrders.map((order) => ({
                id: order.id,
                orderNumber: order.legacyId,
                department: order.department?.slug || null,
                departmentName: order.department?.name || null,
                warehouseOrderId: order.sourceWarehouseOrderId || null,
            })),
        };
    }

    async function pickupPallet(palletId, options = {}) {
        return updatePalletStatus(palletId, PALLET_STATUS.PICKED_UP_BY_DRIVER, {
            expectedStatuses: [PALLET_STATUS.WAITING_FOR_DRIVER_PICKUP],
            userId: options.userId,
        });
    }

    async function deliverPallet(palletId, options = {}) {
        return updatePalletStatus(palletId, PALLET_STATUS.DELIVERED_BY_DRIVER, {
            expectedStatuses: [PALLET_STATUS.WAITING_FOR_DRIVER_PICKUP, PALLET_STATUS.PICKED_UP_BY_DRIVER],
            userId: options.userId,
        });
    }

    return {
        deliverPallet,
        getPalletDetails,
        listActiveJobs,
        pickupPallet,
    };
}

module.exports = createDriverApiService;
