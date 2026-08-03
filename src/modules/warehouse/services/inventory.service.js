const createRelationalOrdersService = require('../../orders/services/relational-orders.service');
const { PALLET_STATUS } = require('../../../shared/constants/statuses.constants');

const ROLL_LASER_TABS = Object.freeze([
    { tabKey: 'laser-groszek', laserName: 'Laser Groszek' },
    { tabKey: 'laser-kamionka', laserName: 'Laser Kamionka' },
    { tabKey: 'laser-groszek-tomek', laserName: 'Laser Groszek Tomek' },
]);

const LEGACY_ROLL_TAB_MAP = Object.freeze({
    'laser-andrzej': 'laser-kamionka',
    'groszek-laskowa': 'laser-groszek',
    'laser-tomek': 'laser-groszek-tomek',
});

const LEGACY_LASER_NAME_BY_TAB = Object.freeze({
    'laser-andrzej': 'Laser Kamionka',
    'groszek-laskowa': 'Laser Groszek',
    'laser-tomek': 'Laser Groszek Tomek',
});

const LASER_NAME_BY_TAB = Object.freeze(
    ROLL_LASER_TABS.reduce((result, item) => {
        result[item.tabKey] = item.laserName;
        return result;
    }, {}),
);

function normalizeEmpty(value) {
    if (value === null || value === undefined || value === '' || value === 'Brak') return null;
    return value;
}

function parseNumber(value) {
    const normalized = normalizeEmpty(value);
    if (normalized === null) return null;
    const number = Number(String(normalized).replace(',', '.'));
    return Number.isFinite(number) ? number : null;
}

function parseDate(value) {
    const normalized = normalizeEmpty(value);
    if (normalized === null) return null;
    const date = new Date(normalized);
    return Number.isNaN(date.getTime()) ? null : date;
}

function formatNumber(value) {
    if (value === null || value === undefined) return 'Brak';
    return Number(value)
        .toFixed(2)
        .replace(/\.?0+$/, '');
}

function normalizeRollTab(tabKey, roll = {}) {
    const mappedTab = LEGACY_ROLL_TAB_MAP[tabKey] || tabKey;
    if (mappedTab !== 'blacha-08') return mappedTab;

    const width = parseNumber(roll.width) || 0;
    const hardness = parseNumber(roll.hardness) || 999;
    if (width >= 1100 && width <= 1400 && hardness <= 5) return 'laser-kamionka';
    if (width >= 1400 && width <= 1560 && hardness <= 5) return 'laser-groszek-tomek';
    return 'laser-groszek';
}

function toClientRoll(row) {
    return {
        number: row.number,
        date: row.receivedDate || 'Brak',
        weight: formatNumber(row.weight),
        width: formatNumber(row.width),
        thickness: formatNumber(row.thickness),
        grade: row.grade || 'Brak',
        hardness: formatNumber(row.hardness),
        status: row.status || 'Brak',
        installDate: row.installDate || 'Brak',
        machine: row.machine || undefined,
        installedTimestamp: row.installedAt?.toISOString(),
        partialInstall: row.partialInstall || undefined,
        originalWeightBeforePartial: formatNumber(row.originalWeightBeforePartial),
        laserName: row.laser?.name || LASER_NAME_BY_TAB[row.tabKey] || undefined,
    };
}

function stripUndefined(record) {
    return Object.fromEntries(Object.entries(record).filter(([, value]) => value !== undefined));
}

function toSheetRollRecord({ tabKey, roll, index, laserIdByName }) {
    const normalizedTab = normalizeRollTab(tabKey, roll);
    const laserName = roll.laserName || LASER_NAME_BY_TAB[normalizedTab] || LEGACY_LASER_NAME_BY_TAB[tabKey];
    const laserId = laserName ? laserIdByName.get(laserName) || null : null;

    return stripUndefined({
        tabKey: normalizedTab,
        number: String(roll.number || '').trim(),
        receivedDate: normalizeEmpty(roll.date),
        weight: parseNumber(roll.weight),
        width: parseNumber(roll.width),
        thickness: parseNumber(roll.thickness),
        grade: normalizeEmpty(roll.grade),
        hardness: parseNumber(roll.hardness),
        status: normalizeEmpty(roll.status),
        installDate: normalizeEmpty(roll.installDate),
        machine: normalizeEmpty(roll.machine),
        installedAt: parseDate(roll.installedTimestamp),
        partialInstall: Boolean(roll.partialInstall),
        originalWeightBeforePartial: parseNumber(roll.originalWeightBeforePartial),
        laserId,
        sortOrder: index,
        payload: roll,
    });
}

const DEPARTMENT_LABELS = {
    progi: 'Progi',
    blotniki: 'Błotniki',
    ss: 'SS',
    opaski: 'Opaski',
};

function createInventoryService({ db, ordersBroadcast, warehouseBroadcast }) {
    const { sheetRoll } = db.prisma;
    const relationalOrdersService = createRelationalOrdersService({ db });

    function normalizeText(value) {
        return String(value || '').trim();
    }

    function palletKey(pallet) {
        return normalizeText(pallet?.name || pallet?.id);
    }

    function departmentName(slug) {
        const department = normalizeText(slug) || 'progi';
        return DEPARTMENT_LABELS[department] || department;
    }

    function buildPalletEvents({ order, previousPallets, nextPallets }) {
        const previousByName = new Map(
            (previousPallets || [])
                .map((pallet) => [palletKey(pallet), pallet])
                .filter(([name]) => name),
        );

        const nextByName = new Map(
            (nextPallets || [])
                .map((pallet) => [palletKey(pallet), pallet])
                .filter(([name]) => name),
        );
        const events = [];

        (nextPallets || []).forEach((pallet) => {
            const name = palletKey(pallet);
            if (!name) return;

            const previousPallet = previousByName.get(name);
            const baseEvent = {
                department: order?.department || 'progi',
                departmentName: departmentName(order?.department),
                orderId: order?.id || null,
                orderName: order?.name || order?.Nazwa || order?.id || '',
                warehouseOrderId: order?.sourceWarehouseOrderId || null,
                warehouseOrderNumber: order?.sourceWarehouseOrderNumber || '',
                palletName: name,
                pallet,
            };

            if (!previousPallet) {
                events.push({
                    ...baseEvent,
                    type: 'department_pallet_created',
                });
                return;
            }

            if (String(previousPallet.status || previousPallet.statusCode || '') !== String(pallet.status || pallet.statusCode || '')) {
                events.push({
                    ...baseEvent,
                    type: 'department_pallet_status_changed',
                    status: pallet.status || pallet.statusCode || '',
                    statusLabel: pallet.statusLabel || '',
                    ready: Boolean(pallet.ready),
                });
            }

            if (String(previousPallet.type || '') !== String(pallet.type || '')) {
                events.push({
                    ...baseEvent,
                    type: 'department_pallet_type_changed',
                    palletType: pallet.type || '',
                });
            }

            if (Number(previousPallet.extraWeight || 0) !== Number(pallet.extraWeight || 0)) {
                events.push({
                    ...baseEvent,
                    type: 'department_pallet_data_changed',
                });
            }
        });

        previousByName.forEach((pallet, name) => {
            if (nextByName.has(name)) return;
            events.push({
                department: order?.department || 'progi',
                departmentName: departmentName(order?.department),
                orderId: order?.id || null,
                orderName: order?.name || order?.Nazwa || order?.id || '',
                warehouseOrderId: order?.sourceWarehouseOrderId || null,
                warehouseOrderNumber: order?.sourceWarehouseOrderNumber || '',
                palletName: name,
                pallet,
                type: 'department_pallet_deleted',
            });
        });

        return events;
    }

    function broadcastPalletEvents(result) {
        if (!ordersBroadcast || !result?.order) return;

        if (result.nextPallets) {
            ordersBroadcast.broadcastMessage({
                tab: result.order.id,
                pallets: result.nextPallets,
            });
        }

        buildPalletEvents(result).forEach((event) => {
            ordersBroadcast.broadcastViewUpdate('warehouse-menu', 'all', event);
            if (event.warehouseOrderId) {
                ordersBroadcast.broadcastViewUpdate(
                    'warehouse-order-detail',
                    String(event.warehouseOrderId),
                    event,
                );
                ordersBroadcast.broadcastViewUpdate(
                    'warehouse-pallets',
                    String(event.warehouseOrderId),
                    event,
                );
            }
            if (
                event.type === 'department_pallet_status_changed' &&
                event.status === PALLET_STATUS.WAITING_FOR_DRIVER_PICKUP
            ) {
                warehouseBroadcast?.broadcastDriverUpdate?.({
                    type: 'driver_new_job',
                    department: event.department,
                    departmentName: event.departmentName,
                    orderId: event.orderId,
                    orderName: event.orderName,
                    warehouseOrderId: event.warehouseOrderId,
                    warehouseOrderNumber: event.warehouseOrderNumber,
                    palletName: event.palletName,
                    pallet: event.pallet,
                });
            }
        });
    }

    function getPallets(tab, callback) {
        relationalOrdersService
            .getPallets(tab)
            .then((pallets) => callback(null, pallets))
            .catch(callback);
    }

    function savePallets(tab, data, callback) {
        relationalOrdersService
            .savePallets(tab, data)
            .then((result) => {
                broadcastPalletEvents(result);
                callback(null);
            })
            .catch(callback);
    }

    function deletePallets(tab, callback) {
        relationalOrdersService
            .deletePallets(tab)
            .then(() => callback(null))
            .catch(callback);
    }

    async function getRollLaserIds() {
        await Promise.all(
            ROLL_LASER_TABS.map((laser) =>
                db.prisma.laser.upsert({
                    where: { name: laser.laserName },
                    create: {
                        name: laser.laserName,
                        sortOrder: ROLL_LASER_TABS.indexOf(laser) * 10 + 10,
                    },
                    update: {
                        active: true,
                        sortOrder: ROLL_LASER_TABS.indexOf(laser) * 10 + 10,
                    },
                }),
            ),
        );

        const lasers = await db.prisma.laser.findMany({
            where: { name: { in: ROLL_LASER_TABS.map((laser) => laser.laserName) } },
            select: { id: true, name: true },
        });

        return new Map(lasers.map((laser) => [laser.name, laser.id]));
    }

    function groupRolls(rows) {
        return rows.reduce((result, row) => {
            if (!result[row.tabKey]) result[row.tabKey] = [];
            result[row.tabKey].push(toClientRoll(row));
            return result;
        }, {});
    }

    async function migrateLegacyRollStoreIfNeeded() {
        const existingCount = await sheetRoll.count();
        if (existingCount > 0) return;

        const rows = await db.prisma.$queryRawUnsafe(
            'SELECT "data" FROM "rolls" WHERE "data" IS NOT NULL ORDER BY "id" LIMIT 1',
        );
        const row = rows[0];
        if (!row?.data) return;

        const legacyData = JSON.parse(row.data);
        const laserIdByName = await getRollLaserIds();
        const records = Object.entries(legacyData).flatMap(([tabKey, rolls]) => {
            if (!Array.isArray(rolls)) return [];
            return rolls
                .map((roll, index) => toSheetRollRecord({ tabKey, roll, index, laserIdByName }))
                .filter((roll) => roll.number);
        });

        if (records.length > 0) {
            await sheetRoll.createMany({ data: records });
        }
    }

    function getRolls(callback) {
        migrateLegacyRollStoreIfNeeded()
            .then(() =>
                sheetRoll.findMany({
                    include: { laser: true },
                    orderBy: [{ tabKey: 'asc' }, { sortOrder: 'asc' }, { id: 'asc' }],
                }),
            )
            .then((rows) => callback(null, groupRolls(rows)))
            .catch(callback);
    }

    function saveRolls(rolls, callback) {
        getRollLaserIds()
            .then((laserIdByName) => {
                const records = Object.entries(rolls || {}).flatMap(([tabKey, tabRolls]) => {
                    if (!Array.isArray(tabRolls)) return [];
                    return tabRolls
                        .map((roll, index) =>
                            toSheetRollRecord({ tabKey, roll, index, laserIdByName }),
                        )
                        .filter((roll) => roll.number);
                });

                return db.prisma.$transaction([
                    sheetRoll.deleteMany({}),
                    ...(records.length ? [sheetRoll.createMany({ data: records })] : []),
                ]);
            })
            .then(() => {
                callback(null);
            })
            .catch((error) => {
                callback(error);
            });
    }

    return { deletePallets, getPallets, getRolls, savePallets, saveRolls };
}

module.exports = createInventoryService;
