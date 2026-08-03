const createRelationalOrdersService = require('./relational-orders.service');

function createDepartmentOrdersService({
    db,
    getNicknameByIp,
    ordersBroadcast,
    warehouseMailNotifications,
}) {
    const relationalOrdersService = createRelationalOrdersService({ db, warehouseMailNotifications });

    function getOrdersList({ department } = {}, callback) {
        relationalOrdersService
            .listHeaders({
                isArchived: false,
                department,
                hideWaitingForTransportWarehouseOrders: true,
            })
            .then((ordersList) => callback(null, ordersList))
            .catch(callback);
    }

    function addCreatorData(orders, clientIp) {
        orders.forEach((order) => {
            if (order && !order.createdBy) {
                order.createdBy = clientIp;
                order.createdByNick = getNicknameByIp(clientIp);
            }
        });
    }

    function saveOrdersList(orders, clientIp, { department, sourceClientId } = {}, callback) {
        if (Array.isArray(orders)) addCreatorData(orders, clientIp);
        const previousOrdersPromise = Array.isArray(orders)
            ? relationalOrdersService.listHeaders({ isArchived: false, department })
            : Promise.resolve([]);

        previousOrdersPromise
            .then((previousOrders) => relationalOrdersService
                .saveHeaders(orders, {
                    isArchived: false,
                    clientIp,
                    department,
                })
                .then(() => previousOrders))
            .then((previousOrders) => {
                broadcastNewMenuOrders(previousOrders, orders, department);
                broadcastChangedOrderNotes(previousOrders, orders, department, sourceClientId);
                callback(null);
            })
            .catch(callback);
    }

    function moveOrderDepartment({ orderId, fromDepartment, toDepartment }, callback) {
        if (!orderId || !fromDepartment || !toDepartment) {
            callback(Object.assign(new Error('Missing orderId, fromDepartment or toDepartment'), { code: 'INVALID_INPUT' }));
            return;
        }

        if (fromDepartment === toDepartment) {
            callback(Object.assign(new Error('Order is already in target department'), { code: 'SAME_DEPARTMENT' }));
            return;
        }

        relationalOrdersService
            .moveOrderDepartment({ orderId, fromDepartment, toDepartment })
            .then((order) => {
                if (!order) {
                    callback(Object.assign(new Error('Order not found'), { code: 'NOT_FOUND' }));
                    return;
                }
                callback(null, { success: true, order });
            })
            .catch(callback);
    }

    function markReadyForWarehouse({ orderId, department }, callback) {
        if (!orderId || !department) {
            callback(Object.assign(new Error('Missing orderId or department'), { code: 'INVALID_INPUT' }));
            return;
        }

        relationalOrdersService
            .markReadyForWarehouse({ legacyId: orderId, department })
            .then((order) => {
                if (!order) {
                    callback(Object.assign(new Error('Order not found'), { code: 'NOT_FOUND' }));
                    return;
                }

                ordersBroadcast?.broadcastDepartmentMenuUpdate(department, {
                    type: 'department_order_ready',
                    department,
                    orderId,
                    order,
                });
                ordersBroadcast?.broadcastViewUpdate('warehouse-menu', 'all', {
                    type: 'department_order_ready',
                    department,
                    orderId,
                    order,
                    warehouseOrderId: order.sourceWarehouseOrderId || null,
                });
                if (order.sourceWarehouseOrderId) {
                    ordersBroadcast?.broadcastViewUpdate('warehouse-order-detail', String(order.sourceWarehouseOrderId), {
                        type: 'department_order_ready',
                        department,
                        orderId,
                        order,
                        warehouseOrderId: order.sourceWarehouseOrderId,
                    });
                }
                warehouseMailNotifications?.notifyDepartmentReady({ order }).catch((mailError) => {
                    console.error('Department ready mail failed:', mailError);
                });

                callback(null, { success: true, order });
            })
            .catch(callback);
    }

    function deleteOrderFromSystem({ orderId, department }, callback) {
        if (!orderId || !department) {
            callback(Object.assign(new Error('Missing orderId or department'), { code: 'INVALID_INPUT' }));
            return;
        }

        relationalOrdersService
            .deleteOrderFromSystem({ legacyId: orderId, department })
            .then((order) => {
                if (!order) {
                    callback(Object.assign(new Error('Order not found'), { code: 'NOT_FOUND' }));
                    return;
                }

                ordersBroadcast?.broadcastDepartmentMenuUpdate(department, {
                    type: 'department_order_deleted',
                    department,
                    orderId,
                    order,
                });
                const warehouseOrderId = order.detachedWarehouseOrderId || order.sourceWarehouseOrderId;
                if (warehouseOrderId) {
                    ordersBroadcast?.broadcastViewUpdate('warehouse-menu', 'all', {
                        type: 'department_order_deleted',
                        department,
                        orderId,
                        warehouseOrderId,
                    });
                    ordersBroadcast?.broadcastViewUpdate('warehouse-order-detail', String(warehouseOrderId), {
                        type: 'department_order_deleted',
                        department,
                        orderId,
                        warehouseOrderId,
                    });
                }

                callback(null, { success: true, order });
            })
            .catch(callback);
    }

    function normalizeNotes(value) {
        return String(value || '');
    }

    function broadcastNewMenuOrders(previousOrders, nextOrders, department) {
        if (!ordersBroadcast || !Array.isArray(previousOrders) || !Array.isArray(nextOrders)) return;

        const previousIds = new Set(previousOrders.map((order) => String(order.id)));

        nextOrders.forEach((order) => {
            if (!order?.id || previousIds.has(String(order.id))) return;

            const orderDepartment = order.department || department || 'progi';
            ordersBroadcast.broadcastDepartmentNotification({
                type: 'new_menu_order',
                department: orderDepartment,
                order: {
                    id: order.id,
                    name: order.name,
                    dateTo: order.dateTo,
                    company: order.company,
                },
            });
        });
    }

    function broadcastChangedOrderNotes(previousOrders, nextOrders, department, sourceClientId) {
        if (!ordersBroadcast || !Array.isArray(previousOrders) || !Array.isArray(nextOrders)) return;

        const previousNotesById = new Map(
            previousOrders.map((order) => [String(order.id), normalizeNotes(order.uwagi)]),
        );

        nextOrders.forEach((order) => {
            if (!order?.id) return;

            const orderId = String(order.id);
            const uwagi = normalizeNotes(order.uwagi);
            if (!previousNotesById.has(orderId) || previousNotesById.get(orderId) === uwagi) return;

            ordersBroadcast.broadcastOrderNotesUpdated(
                order.department || department,
                orderId,
                uwagi,
                sourceClientId ? { excludeClientId: sourceClientId, sourceClientId } : {},
            );
        });
    }

    return {
        deleteOrderFromSystem,
        getOrdersList,
        markReadyForWarehouse,
        moveOrderDepartment,
        saveOrdersList,
    };
}

module.exports = createDepartmentOrdersService;
