const createRelationalOrdersService = require('./relational-orders.service');

function createServiceError(code, cause, payload) {
    const error = new Error(code);
    error.code = code;
    error.cause = cause;
    error.payload = payload;
    return error;
}

function createOrdersDataService({
    db,
    getNicknameByIp,
    ordersBroadcast,
}) {
    const relationalOrdersService = createRelationalOrdersService({ db });

    function getOrdersViewPage() {
        return 'progi-index';
    }

    function broadcastWarehouseItemEvent(payload) {
        if (!payload?.warehouseOrderId) return;
        ordersBroadcast.broadcastViewUpdate('warehouse-menu', 'all', payload);
        ordersBroadcast.broadcastViewUpdate(
            'warehouse-order-detail',
            String(payload.warehouseOrderId),
            payload,
        );
        ordersBroadcast.broadcastViewUpdate(
            'warehouse-pallets',
            String(payload.warehouseOrderId),
            payload,
        );
    }

    function broadcastCreatedWarehouseItems(createdItems, { sourceClientId = null } = {}) {
        (Array.isArray(createdItems) ? createdItems : []).forEach((createdItem) => {
            broadcastWarehouseItemEvent({
                type: 'warehouse_order_item_added_from_department',
                department: createdItem.department || 'progi',
                tab: createdItem.tab,
                orderId: createdItem.orderId,
                warehouseOrderId: createdItem.warehouseOrderId,
                warehouseOrderNumber: createdItem.warehouseOrderNumber || '',
                warehouseOrderItemId: createdItem.warehouseOrderItemId || null,
                createdWarehouseItem: Boolean(createdItem.createdWarehouseItem),
                item: createdItem.item || null,
                sourceClientId,
            });
        });
    }

    function getOrders(tab, callback) {
        relationalOrdersService
            .getOrderItems(tab)
            .then((orders) => callback(null, orders))
            .catch(callback);
    }

    function saveOrders(tab, orders, { clientIp, modifiedBy, modifiedById, sourceClientId }, callback) {
        relationalOrdersService
            .saveOrderItems(tab, orders, { clientIp, modifiedById })
            .then((result) => {
                ordersBroadcast.broadcastViewUpdate(
                    getOrdersViewPage(tab),
                    tab,
                    {
                        type: 'orders_saved',
                        tab,
                        modifiedBy,
                        sourceClientId,
                    },
                    { excludeClientId: sourceClientId },
                );
                broadcastCreatedWarehouseItems(result?.createdWarehouseItems, { sourceClientId });
                callback(null);
            })
            .catch((error) => callback(createServiceError('SAVE_ORDERS', error)));
    }

    function patchOrder(
        { tab, orderId, field, value, timestamp, clientId, clientIp, modifiedBy, modifiedById },
        callback,
    ) {
        relationalOrdersService
            .patchOrderItem({ legacyId: tab, itemId: orderId, field, value, timestamp, modifiedById })
            .then((patchResult) => {
                if (!patchResult) return callback(createServiceError('NOT_FOUND'));
                if (patchResult.conflict) {
                    return callback(
                        createServiceError('CONFLICT', null, {
                            error: 'conflict',
                            serverValue: patchResult.serverValue,
                            serverTimestamp: patchResult.serverTimestamp,
                        }),
                    );
                }

                const serverTimestamp = patchResult.serverTimestamp || Date.now();
                const broadcastOrderId = patchResult.item?.id || orderId;
                ordersBroadcast.broadcastViewUpdate(
                    getOrdersViewPage(tab),
                    tab,
                    {
                        type: 'order_data_changed',
                        page: getOrdersViewPage(tab),
                        tab,
                        orderId: broadcastOrderId,
                        field,
                        modifiedBy,
                        serverTimestamp,
                        sourceClientId: clientId,
                    },
                    { excludeClientId: clientId },
                );

                if (field === 'Status') {
                    ordersBroadcast.broadcastMessage({
                        type: 'statusUpdate',
                        tab,
                        orderId: broadcastOrderId,
                        value,
                        timestamp: serverTimestamp,
                        department: patchResult.department || 'progi',
                        progressChanged: Boolean(patchResult.progressChanged),
                        sourceClientId: clientId,
                    });

                    if (patchResult.laserCutMarked) {
                        ordersBroadcast.broadcastViewUpdate(
                            'laser',
                            'all',
                            {
                                type: 'laser_order_status_changed',
                                tab,
                                orderId: broadcastOrderId,
                                value,
                                timestamp: serverTimestamp,
                                sourceClientId: clientId,
                                order: patchResult.item || null,
                            },
                        );
                        ordersBroadcast.broadcastLaserUpdate?.({
                            type: 'laser_order_status_changed',
                            orderId: broadcastOrderId,
                        });
                    }

                    if (
                        patchResult.sourceWarehouseItemReady
                        && patchResult.progressChanged
                        && patchResult.sourceWarehouseOrderId
                    ) {
                        broadcastWarehouseItemEvent({
                            type: 'warehouse_order_item_completed',
                            department: patchResult.department || 'progi',
                            tab,
                            orderId: broadcastOrderId,
                            warehouseOrderId: patchResult.sourceWarehouseOrderId,
                            warehouseOrderNumber: patchResult.sourceWarehouseOrderNumber || '',
                            warehouseOrderItemId: patchResult.sourceWarehouseOrderItemId || null,
                            item: patchResult.item || null,
                            sourceClientId: clientId,
                        });
                    }

                    if (
                        patchResult.sourceWarehouseItemReopened
                        && patchResult.progressChanged
                        && patchResult.sourceWarehouseOrderId
                    ) {
                        broadcastWarehouseItemEvent({
                            type: 'warehouse_order_item_production_reopened',
                            department: patchResult.department || 'progi',
                            tab,
                            orderId: broadcastOrderId,
                            warehouseOrderId: patchResult.sourceWarehouseOrderId,
                            warehouseOrderNumber: patchResult.sourceWarehouseOrderNumber || '',
                            warehouseOrderItemId: patchResult.sourceWarehouseOrderItemId || null,
                            item: patchResult.item || null,
                            sourceClientId: clientId,
                        });
                    }
                }

                if (field === 'Laser') {
                    ordersBroadcast.broadcastViewUpdate(
                        'laser',
                        'all',
                        {
                            type: 'laser_assignment_changed',
                            tab,
                            orderId: broadcastOrderId,
                            laser: value,
                            modifiedBy: getNicknameByIp(clientIp),
                            order: patchResult.item || null,
                        },
                    );
                    ordersBroadcast.broadcastLaserUpdate?.({
                        type: 'laser_assignment_changed',
                        orderId: broadcastOrderId,
                    });
                }

                if (field === 'Paleta' && patchResult.sourceWarehouseOrderId) {
                    const warehousePalletPayload = {
                        type: 'order_data_changed',
                        tab,
                        orderId: broadcastOrderId,
                        field,
                        value,
                        modifiedBy,
                        serverTimestamp,
                        department: patchResult.department || 'progi',
                        warehouseOrderId: patchResult.sourceWarehouseOrderId,
                        item: patchResult.item || null,
                        sourceClientId: clientId,
                    };
                    ordersBroadcast.broadcastViewUpdate('warehouse-menu', 'all', warehousePalletPayload);
                    ordersBroadcast.broadcastViewUpdate(
                        'warehouse-order-detail',
                        String(patchResult.sourceWarehouseOrderId),
                        warehousePalletPayload,
                    );
                    ordersBroadcast.broadcastViewUpdate(
                        'warehouse-pallets',
                        String(patchResult.sourceWarehouseOrderId),
                        warehousePalletPayload,
                    );
                }

                callback(null, {
                    success: true,
                    orderId: broadcastOrderId,
                    field,
                    value,
                    serverTimestamp,
                });
            })
            .catch((error) => callback(createServiceError('SAVE_UPDATE', error)));
    }

    function deleteOrderItem({ tab, itemId, modifiedBy, sourceClientId }, callback) {
        relationalOrdersService
            .deleteOrderItem({ legacyId: tab, itemId })
            .then((deleteResult) => {
                if (!deleteResult) return callback(createServiceError('NOT_FOUND'));

                ordersBroadcast.broadcastViewUpdate(
                    getOrdersViewPage(tab),
                    tab,
                    {
                        type: 'order_item_deleted',
                        tab,
                        orderId: deleteResult.orderId || itemId,
                        itemId: deleteResult.orderId || itemId,
                        modifiedBy,
                        serverTimestamp: deleteResult.serverTimestamp || Date.now(),
                        sourceClientId,
                    },
                    { excludeClientId: sourceClientId },
                );

                callback(null, { success: true, ...deleteResult });
            })
            .catch((error) => callback(createServiceError('SAVE_ORDERS', error)));
    }

    return {
        deleteOrderItem,
        getOrders,
        patchOrder,
        saveOrders,
    };
}

module.exports = createOrdersDataService;
