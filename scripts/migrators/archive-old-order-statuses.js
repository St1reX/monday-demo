const { prisma } = require('../../src/config/prisma');

const ARCHIVED_LABEL = 'Zarchiwizowane';
const STATUSES_TO_ARCHIVE = Object.freeze([
    'Wysłane do zamawiającego',
    'Wysłane na magazyn',
    'Na Magazynie',
]);

function normalizeStatus(value) {
    return String(value || '').trim().toLowerCase();
}

function shouldArchiveStatus(value) {
    const normalized = normalizeStatus(value);
    return STATUSES_TO_ARCHIVE.some((status) => normalizeStatus(status) === normalized);
}

function normalizeLegacyOrder(order) {
    return {
        ...order,
        status: ARCHIVED_LABEL,
        Status: order.Status === undefined ? undefined : ARCHIVED_LABEL,
        magazynStatus: ARCHIVED_LABEL,
        isArchived: true,
        archivedAt: order.archivedAt || new Date().toISOString().slice(0, 10),
    };
}

function parseJsonList(value) {
    try {
        const parsed = JSON.parse(value || '[]');
        return Array.isArray(parsed) ? parsed : [];
    } catch (error) {
        console.warn('Skipping malformed legacy order store row:', error.message);
        return [];
    }
}

async function getExistingOrderStatusLabels() {
    const rows = await prisma.$queryRaw`
        SELECT enum_values.enumlabel
        FROM pg_enum enum_values
        JOIN pg_type enum_types ON enum_types.oid = enum_values.enumtypid
        WHERE enum_types.typname = 'order_status'
    `;

    return new Set(rows.map((row) => row.enumlabel));
}

async function migrateRelationalOrders() {
    const existingLabels = await getExistingOrderStatusLabels();
    const labelsToArchive = STATUSES_TO_ARCHIVE.filter((status) => existingLabels.has(status));
    if (!labelsToArchive.length) return 0;

    let count = 0;
    for (const label of labelsToArchive) {
        const result = await prisma.$executeRaw`
            UPDATE "orders_rel"
            SET "status" = 'Zarchiwizowane',
                "is_archived" = true,
                "legacy_tab" = 'archive_orders'
            WHERE "status" = ${label}::order_status
        `;
        count += Number(result) || 0;
    }

    return count;
}

async function migrateLegacyOrderStores() {
    const [ordersListRows, archiveRows] = await Promise.all([
        prisma.ordersListStore.findMany({ orderBy: { id: 'asc' } }),
        prisma.archiveOrdersStore.findMany({ orderBy: { id: 'asc' } }),
    ]);

    const archiveIds = new Set();
    let migratedCount = 0;

    for (const row of archiveRows) {
        const archiveOrders = parseJsonList(row.data);
        let rowChanged = false;

        const normalizedArchiveOrders = archiveOrders.map((order) => {
            if (
                shouldArchiveStatus(order?.magazynStatus) ||
                shouldArchiveStatus(order?.status) ||
                shouldArchiveStatus(order?.Status)
            ) {
                rowChanged = true;
                migratedCount += 1;
                return normalizeLegacyOrder(order);
            }
            return order;
        });

        normalizedArchiveOrders.forEach((order) => {
            if (order?.id) archiveIds.add(String(order.id));
        });

        if (rowChanged) {
            await prisma.archiveOrdersStore.update({
                where: { id: row.id },
                data: {
                    data: JSON.stringify(normalizedArchiveOrders),
                    version: { increment: 1 },
                },
            });
        }
    }

    if (!ordersListRows.length) return migratedCount;

    const movedOrders = [];

    for (const row of ordersListRows) {
        const orders = parseJsonList(row.data);
        const remainingOrders = [];
        let rowChanged = false;

        for (const order of orders) {
            if (
                shouldArchiveStatus(order?.magazynStatus) ||
                shouldArchiveStatus(order?.status) ||
                shouldArchiveStatus(order?.Status)
            ) {
                const archivedOrder = normalizeLegacyOrder(order);
                movedOrders.push(archivedOrder);
                migratedCount += 1;
                rowChanged = true;
            } else {
                remainingOrders.push(order);
            }
        }

        if (rowChanged) {
            await prisma.ordersListStore.update({
                where: { id: row.id },
                data: {
                    data: JSON.stringify(remainingOrders),
                    version: { increment: 1 },
                },
            });
        }
    }

    if (!movedOrders.length) return migratedCount;

    const archiveRow = archiveRows[0];
    const archiveOrders = archiveRow ? parseJsonList(archiveRow.data) : [];

    for (const order of movedOrders) {
        const orderId = String(order?.id || '');
        if (orderId && archiveIds.has(orderId)) continue;
        archiveOrders.push(order);
        if (orderId) archiveIds.add(orderId);
    }

    if (archiveRow) {
        await prisma.archiveOrdersStore.update({
            where: { id: archiveRow.id },
            data: {
                data: JSON.stringify(archiveOrders),
                version: { increment: 1 },
            },
        });
    } else {
        await prisma.archiveOrdersStore.create({
            data: {
                data: JSON.stringify(archiveOrders),
            },
        });
    }

    return migratedCount;
}

async function main() {
    const relationalCount = await migrateRelationalOrders();
    const legacyCount = await migrateLegacyOrderStores();

    console.log(`Archived old order statuses. relational=${relationalCount}, legacy=${legacyCount}`);
}

main()
    .catch((error) => {
        console.error(error);
        process.exitCode = 1;
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
