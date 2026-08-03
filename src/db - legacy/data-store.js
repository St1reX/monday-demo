function createDataStore({
    db,
    ordersBroadcast,
    getNicknameByIp,
    detectOrderChanges,
    logOrderChange,
}) {
    const PRODUCT_DEPARTMENTS = ['progi', 'blotniki', 'ss', 'opaski'];
    const STORE_MODEL_BY_TABLE = {
        orders: 'orderStore',
        pallets: 'palletStore',
        cutting_pallets: 'cuttingPalletStore',
        orders_list: 'ordersListStore',
        archive_orders: 'archiveOrdersStore',
        braki_archive_orders: 'brakiArchiveOrdersStore',
        tasks: 'taskStore',
    };
    const SINGLE_ROW_TABLES = new Set([
        'orders_list',
        'archive_orders',
        'braki_archive_orders',
        'tasks',
    ]);
    const ARCHIVE_TABLES = new Set([
        'archive_orders',
        'braki_archive_orders',
    ]);
    const ORDER_LIST_TABLES = new Set(['orders_list']);

    function createStoreError(table) {
        return new Error(`Unsupported data-store table: ${table}`);
    }

    function getStoreModel(table) {
        const modelName = STORE_MODEL_BY_TABLE[table];
        const model = modelName && db.prisma ? db.prisma[modelName] : null;
        if (!model) throw createStoreError(table);
        return model;
    }

    function getStoreWhere(table, tab) {
        return SINGLE_ROW_TABLES.has(table) || !tab ? undefined : { tab };
    }

    function normalizeStoreData(row) {
        return row && typeof row.data === 'string' ? row.data : row?.data ? JSON.stringify(row.data) : null;
    }

    function parseStoreData(row, fallback = []) {
        const data = normalizeStoreData(row);
        if (!data) return fallback;
        const parsed = JSON.parse(data);
        return parsed == null ? fallback : parsed;
    }

    function ensureItemIds(data) {
        if (!Array.isArray(data)) return data;
        data.forEach((item) => {
            if (item && typeof item === 'object' && !item.id) {
                const source =
                    (item.Model || item.model || '') +
                    (item.SKU || item.Kod || '') +
                    (item['Numer Kontrahenta'] || '');
                item.id = source
                    ? 'gen_' + Buffer.from(source).toString('base64').substring(0, 16)
                    : 'uuid_' + Math.random().toString(36).substring(2, 11) + Date.now().toString(36).slice(-4);
            }
        });
        return data;
    }

    function filterReadableData(table, data) {
        if (!Array.isArray(data)) return data;
        ensureItemIds(data);
        return data.filter((item) => {
            if (!item) return false;
            if (ARCHIVE_TABLES.has(table)) return item.id && (item.name || item.Nazwa);
            return item.id || item.Model || item.model || item.Nazwa || item.name;
        });
    }

    function sanitizeBeforeSave(table, data) {
        if (ARCHIVE_TABLES.has(table) && Array.isArray(data)) {
            return data.filter((order) => order && order.id && (order.name || order.Nazwa));
        }
        if (table === 'tasks' && Array.isArray(data)) {
            return data.filter((task) => task && task.id && task.computer);
        }
        return data;
    }

    function addCreatorData(data, clientIp) {
        if (!clientIp || !Array.isArray(data)) return;
        data.forEach((order) => {
            if (order && !order.createdBy) {
                order.createdBy = clientIp;
                order.createdByNick = getNicknameByIp(clientIp);
                order.lastModified = Date.now();
            }
        });
    }

    function ensureLastModified(data) {
        if (!Array.isArray(data)) return;
        data.forEach((order) => {
            if (order && !order.lastModified) order.lastModified = Date.now();
        });
    }

    function getBrakiDepartmentFromTab(tab) {
        if (tab === 'braki_orders') return 'progi';
        if (!tab || !tab.startsWith('braki_orders_')) return null;

        const department = tab.replace('braki_orders_', '');
        return PRODUCT_DEPARTMENTS.includes(department) ? department : null;
    }

    async function findStoreRow(table, tab, select = { id: true, data: true, version: true }) {
        const model = getStoreModel(table);
        return model.findFirst({
            where: getStoreWhere(table, tab),
            select,
        });
    }

    async function upsertStoreRow(table, tab, serializedData) {
        const model = getStoreModel(table);
        const row = await findStoreRow(table, tab, { id: true });
        if (row) {
            await model.update({
                where: { id: row.id },
                data: { data: serializedData },
            });
            return row;
        }

        const createData = { data: serializedData };
        if (!SINGLE_ROW_TABLES.has(table) && tab) createData.tab = tab;
        await model.create({ data: createData });
        return null;
    }

    function atomicUpdateLoop(table, keyColumn, keyValue, updateFn, maxRetries = 3, callback) {
        let attempts = 0;
        const model = getStoreModel(table);

        function attempt() {
            attempts++;
            model.findFirst({
                where: { [keyColumn]: keyValue },
                select: { id: true, data: true, version: true },
            }).then((row) => {
                let currentData = null;
                if (row) {
                    try {
                        currentData = parseStoreData(row, null);
                    } catch (error) {
                        currentData = null;
                    }
                }

                const newData = updateFn(currentData);
                const serializedData = JSON.stringify(newData);

                if (!row) {
                    return model.create({
                        data: {
                            [keyColumn]: keyValue,
                            data: serializedData,
                            version: 1,
                        },
                    }).then(() => callback(null, { success: true, action: 'inserted' }));
                }

                return model.updateMany({
                    where: { id: row.id, version: row.version || 0 },
                    data: {
                        data: serializedData,
                        version: { increment: 1 },
                    },
                }).then((result) => {
                    if (result.count > 0) return callback(null, { success: true, action: 'updated' });
                    if (attempts < maxRetries) return setTimeout(attempt, Math.random() * 50 + 10);
                    return callback(new Error('Max retries exceeded for atomic update'));
                });
            }).catch((error) => {
                if (attempts < maxRetries) return setTimeout(attempt, Math.random() * 50 + 10);
                return callback(error);
            });
        }

        attempt();
    }

    function getData(table, tab, callback) {
        findStoreRow(table, tab, { data: true })
            .then((row) => {
                const data = parseStoreData(row, []);
                callback(null, filterReadableData(table, data));
            })
            .catch((error) => {
                console.error(`Error fetching data from ${table}: `, error.message);
                callback(error, null);
            });
    }

    function saveData(table, tab, data, callback, clientIp = null, options = {}) {
        const modifiedBy = options.modifiedBy || (clientIp ? getNicknameByIp(clientIp) : null);
        const sourceClientId = options.sourceClientId || null;
        const nextData = sanitizeBeforeSave(table, data);

        ensureItemIds(nextData);
        addCreatorData(nextData, clientIp);
        ensureLastModified(nextData);

        let serializedData;
        try {
            serializedData = JSON.stringify(nextData);
        } catch (jsonErr) {
            console.error('Error serializing data:', jsonErr);
            callback(jsonErr);
            return;
        }

        findStoreRow(table, tab, { id: true, data: true })
            .then((row) => {
                let previousData = [];
                try {
                    previousData = parseStoreData(row, []);
                } catch (parseErr) {
                    console.error('Error parsing previous data:', parseErr);
                }
                return upsertStoreRow(table, tab, serializedData).then(() => previousData);
            })
            .then((previousData) => {
                if (table === 'orders' && clientIp) {
                    const changes = detectOrderChanges(previousData, nextData);
                    changes.forEach((change) => logOrderChange(clientIp, change));
                }

                handleOrdersUpdate(table, tab, nextData, previousData, { modifiedBy, sourceClientId });

                if (ORDER_LIST_TABLES.has(table) || SINGLE_ROW_TABLES.has(table)) {
                    if (!options.skipBroadcast) ordersBroadcast.broadcastUpdate(table, nextData);
                } else if (table !== 'orders') {
                    const message =
                        table === 'pallets'
                            ? { tab, pallets: nextData }
                            : { tab, orders: nextData, modifiedBy, sourceClientId };
                    ordersBroadcast.broadcastMessage(message);
                }

                callback(null);
            })
            .catch((error) => {
                console.error(`Error saving ${table}: `, error.message);
                callback(error);
            });
    }

    function handleOrdersUpdate(table, tab, data, previousData = [], options = {}) {
        if (table === 'orders') {
            emitTabUpdate(tab, { ...options, orders: data });

            if (getBrakiDepartmentFromTab(tab) && data.length > previousData.length) {
                const newOrders = data.filter(
                    (order) => order && order.id && !previousData.some((prevOrder) => prevOrder.id === order.id),
                );

                const department = getBrakiDepartmentFromTab(tab);
                if (!department) return;

                newOrders.forEach((newOrder) => {
                    ordersBroadcast.broadcastDepartmentNotification({
                        type: 'new_braki_product',
                        department,
                        product: {
                            Nazwa: newOrder.Nazwa || 'Nowy produkt',
                            Wymiar: newOrder.Wymiar || '',
                            Sztuki: newOrder.Sztuki || 1,
                            'Do kogo': newOrder['Do kogo'] || '',
                            id: newOrder.id,
                            SKU: newOrder.SKU || '',
                        },
                    });
                });
            }
        } else if (ORDER_LIST_TABLES.has(table) && data.length > previousData.length) {
            const newOrders = data.filter(
                (order) => order && order.id && !previousData.some((prevOrder) => prevOrder.id === order.id),
            );
            const department = table === 'orders_list' ? 'progi' : table.replace('orders_list_', '');

            newOrders.forEach((newOrder) => {
                ordersBroadcast.broadcastDepartmentNotification({
                    type: 'new_menu_order',
                    department,
                    order: {
                        id: newOrder.id,
                        name: newOrder.name,
                        dateTo: newOrder.dateTo,
                        company: newOrder.company,
                    },
                });
            });
        }
    }

    function emitTabUpdate(tab, options = {}) {
        const sourceClientId = options.sourceClientId || null;
        const modifiedBy = options.modifiedBy || null;
        const changedData = {};

        ['orders'].forEach((key) => {
            if (Object.prototype.hasOwnProperty.call(options, key)) changedData[key] = options[key];
        });

        if (Object.keys(changedData).length === 0) return;

        ordersBroadcast.broadcastMessage({
            tab,
            ...changedData,
            ...(sourceClientId ? { sourceClientId } : {}),
            ...(modifiedBy ? { modifiedBy } : {}),
        }, sourceClientId ? { excludeClientId: sourceClientId } : {});
    }

    function deleteData(table, tab, callback) {
        const model = getStoreModel(table);
        model.deleteMany({ where: getStoreWhere(table, tab) })
            .then(() => callback(null))
            .catch((error) => {
                console.error(`Error deleting from ${table}: `, error.message);
                callback(error);
            });
    }

    return {
        atomicUpdateLoop,
        broadcastTabUpdate: emitTabUpdate,
        deleteData,
        getData,
        saveData,
    };
}

module.exports = createDataStore;
