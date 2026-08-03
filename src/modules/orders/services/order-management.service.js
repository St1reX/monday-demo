const createRelationalBrakiShortagesService = require('../../braki/services/relational-braki-shortages.service');

function createServiceError(status, message) {
    const error = new Error(message);
    error.status = status;
    return error;
}

function createOrderManagementService({
    db,
    getNicknameByIp,
    ordersBroadcast,
}) {
    const PRODUCT_DEPARTMENTS = ['progi', 'blotniki', 'ss', 'opaski'];
    const relationalBrakiShortagesService = createRelationalBrakiShortagesService({ db });

    function completeOrder({
        department,
        orderId,
        archiveOrder,
        clientIp,
        completedBy,
        sourceClientId,
    }, callback) {
        const normalizedDepartment = String(department || '').trim().toLowerCase();
        if (!PRODUCT_DEPARTMENTS.includes(normalizedDepartment)) {
            return callback(createServiceError(400, 'Unsupported Braki department'));
        }
        const tab = `braki_orders_${normalizedDepartment}`;

        const orderForArchive = {
            ...archiveOrder,
            id: orderId,
            Status: 'Gotowe',
        };

        if (!orderForArchive.name && orderForArchive.Nazwa) orderForArchive.name = orderForArchive.Nazwa;
        if (!orderForArchive.Nazwa && orderForArchive.name) orderForArchive.Nazwa = orderForArchive.name;
        if (!orderForArchive.createdBy) {
            orderForArchive.createdBy = clientIp;
            orderForArchive.createdByNick = getNicknameByIp(clientIp);
        }
        const completedByName =
            String(completedBy || '').trim() ||
            String(orderForArchive.completedBy || orderForArchive['Gotowe przez'] || '').trim() ||
            String(orderForArchive.createdByNick || '').trim() ||
            getNicknameByIp(clientIp) ||
            clientIp ||
            'Nieznany';
        const productLabel =
            String(orderForArchive.SKU || orderForArchive.skuCode || '').trim() ||
            String(orderForArchive.Nazwa || orderForArchive.name || '').trim() ||
            orderId;
        if (!orderForArchive.archivedAtTimestamp) {
            orderForArchive.archivedAtTimestamp = Date.now();
        }

        relationalBrakiShortagesService.markArchived({
            shortageId: orderId,
            departmentSlug: normalizedDepartment,
            order: orderForArchive,
        }).then((archivedShortage) => {
            const orderArchivedEvent = {
                type: 'order_archived',
                tab,
                archiveTable: 'braki_archive_orders',
                orderId,
                order: orderForArchive,
                source: 'shortage_completed',
                sourceClientId,
            };
            const broadcastOptions = sourceClientId ? { excludeClientId: sourceClientId } : {};
            ordersBroadcast.broadcastViewUpdate(
                `${normalizedDepartment}-braki`,
                tab,
                orderArchivedEvent,
                broadcastOptions,
            );
            ordersBroadcast.broadcastViewUpdate(
                'braki-archive',
                'braki_archive_orders',
                orderArchivedEvent,
                broadcastOptions,
            );

            if (orderForArchive.Laser) {
                ordersBroadcast.broadcastViewUpdate('laser', 'all', orderArchivedEvent);
                ordersBroadcast.broadcastViewUpdate('laser', 'all', {
                    type: 'laser_order_status_changed',
                    tab,
                    orderId,
                    value: 'DONE',
                    timestamp: orderForArchive.archivedAtTimestamp,
                    department: normalizedDepartment,
                    order: orderForArchive,
                });
                ordersBroadcast.broadcastLaserUpdate?.({
                    type: 'laser_order_status_changed',
                    orderId,
                });
            }
            ordersBroadcast.broadcastMessage({
                type: 'statusUpdate',
                tab,
                orderId,
                value: 'Gotowe',
                timestamp: orderForArchive.archivedAtTimestamp,
                department: normalizedDepartment,
            });
            ordersBroadcast.broadcastDepartmentNotification({
                type: 'shortage_completed',
                department: normalizedDepartment,
                completedBy: completedByName,
                productLabel,
                message: `Brak produktu ${productLabel} został ukończony i przeniesiony do archiwum przez użytkownika ${completedByName}.`,
                shortage: {
                    id: orderId,
                    skuCode: orderForArchive.SKU || '',
                    model: orderForArchive.Nazwa || orderForArchive.name || '',
                },
                order: orderForArchive,
                sourceClientId,
            });

            if (archivedShortage?.sourceWarehouseOrderId) {
                const warehouseItemEvent = {
                    type: 'warehouse_order_item_completed',
                    department: normalizedDepartment,
                    tab,
                    orderId,
                    warehouseOrderId: archivedShortage.sourceWarehouseOrderId,
                    warehouseOrderNumber: archivedShortage.sourceWarehouseOrder?.orderNumber || '',
                    warehouseOrderItemId: archivedShortage.sourceWarehouseOrderItemId || null,
                    item: orderForArchive,
                    sourceClientId,
                };
                ordersBroadcast.broadcastViewUpdate('warehouse-menu', 'all', warehouseItemEvent);
                ordersBroadcast.broadcastViewUpdate(
                    'warehouse-order-detail',
                    String(archivedShortage.sourceWarehouseOrderId),
                    warehouseItemEvent,
                );
                ordersBroadcast.broadcastViewUpdate(
                    'warehouse-pallets',
                    String(archivedShortage.sourceWarehouseOrderId),
                    warehouseItemEvent,
                );
            }

            callback(null, {
                success: true,
                orderId,
                archivedOrder: orderForArchive,
            });
        }).catch((error) => {
            console.error('[COMPLETE-ORDER] Error completing order:', error.message);
            callback(createServiceError(error.status || 500, error.message || 'Database error'));
        });
    }

    return {
        completeOrder,
    };
}

module.exports = createOrderManagementService;
