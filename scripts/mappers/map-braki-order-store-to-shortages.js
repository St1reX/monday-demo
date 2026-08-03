require('dotenv').config();

const { prisma } = require('../../src/config/prisma');
const { getProductAssigneeData } = require('../../src/modules/products/product-assignee.mapper');

const DEFAULT_DEPARTMENT = 'progi';
const PRODUCT_DEPARTMENTS = ['progi', 'blotniki', 'ss', 'opaski'];
const DEPARTMENT_SHORTCUTS = {
    progi: 'P',
    blotniki: 'B',
    ss: 'S',
    opaski: 'O',
};

function normalizeText(value) {
    if (value === null || value === undefined) return null;
    const normalized = String(value).trim();
    return normalized.length ? normalized : null;
}

function normalizeSku(value) {
    return normalizeText(value)?.toUpperCase() || null;
}

function parseJsonArray(value) {
    if (!value) return [];
    try {
        const parsed = JSON.parse(value);
        return Array.isArray(parsed) ? parsed : [];
    } catch (error) {
        return [];
    }
}

function parseQuantity(order) {
    const value = order?.Sztuki ?? order?.['Ilość'] ?? order?.Ilosc ?? order?.quantity ?? 1;
    const quantity = Number.parseInt(String(value).replace(',', '.'), 10);
    return Number.isFinite(quantity) && quantity > 0 ? quantity : 1;
}

function getDepartmentFromTab(tab) {
    if (tab === 'braki_orders') return DEFAULT_DEPARTMENT;
    if (!tab || !tab.startsWith('braki_orders_')) return null;

    const department = tab.replace('braki_orders_', '');
    return PRODUCT_DEPARTMENTS.includes(department) ? department : null;
}

function getShortageId(order, prefix, index) {
    return (
        normalizeText(order?.id) ||
        normalizeText(order?.shortageId) ||
        normalizeText(order?.orderId) ||
        `${prefix}_${index + 1}`
    );
}

function getModel(order, skuCode) {
    return (
        normalizeText(order?.Nazwa) ||
        normalizeText(order?.Model) ||
        normalizeText(order?.model) ||
        normalizeText(order?.name) ||
        skuCode
    );
}

function getAssignee(order) {
    return normalizeText(order?.assignedTo || order?.['Do kogo'] || order?.Osoba);
}

function getCreatedBy(order) {
    return normalizeText(order?.createdBy || order?.creatorIp);
}

function getCreatedByNick(order) {
    return normalizeText(order?.createdByNick || order?.creatorNick);
}

function getTimestamp(order) {
    return (
        normalizeText(order?.timestamp) ||
        normalizeText(order?.['Data dodania']) ||
        normalizeText(order?.createdAt) ||
        normalizeText(order?.archivedAtTimestamp) ||
        normalizeText(order?.lastModified) ||
        new Date().toISOString()
    );
}

function parseDate(value) {
    if (!value) return null;
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
}

function getArchivedAt(order, isArchived) {
    if (!isArchived) return null;

    if (order?.archivedAtTimestamp) {
        const date = new Date(Number(order.archivedAtTimestamp));
        if (!Number.isNaN(date.getTime())) return date;
    }

    return (
        parseDate(order?.archivedAt) ||
        parseDate(order?.sentToCustomerAt) ||
        parseDate(order?.sentToMagazynAt) ||
        new Date()
    );
}

function getStatus(order, isArchived) {
    return normalizeText(order?.Status || order?.status) || (isArchived ? 'archived' : 'active');
}

function getLaserName(order) {
    return normalizeText(order?.Laser || order?.laser);
}

function isEmptyLaserName(value) {
    const laserName = normalizeText(value);
    if (!laserName) return true;
    return ['brak', '--', '-- brak --'].includes(laserName.toLowerCase());
}

async function getOrCreateDepartment(slug) {
    const normalizedSlug = normalizeText(slug)?.toLowerCase() || DEFAULT_DEPARTMENT;
    return prisma.department.upsert({
        where: { slug: normalizedSlug },
        create: {
            slug: normalizedSlug,
            name: normalizedSlug,
            shortcut: DEPARTMENT_SHORTCUTS[normalizedSlug] || normalizedSlug.charAt(0).toUpperCase(),
        },
        update: {},
        select: { id: true, slug: true },
    });
}

async function getOrCreateProduct(departmentId, order, stats) {
    const skuCode = normalizeSku(order?.SKU || order?.sku || order?.skuCode);
    if (!skuCode) {
        stats.skippedNoSku++;
        return null;
    }

    const product = await prisma.product.findUnique({
        where: { skuCode },
        select: { id: true, assignedToId: true },
    });
    if (product) {
        const assignedTo = getAssignee(order);
        if (assignedTo && !product.assignedToId) {
            await prisma.product.update({
                where: { id: product.id },
                data: await getProductAssigneeData(prisma, assignedTo),
            });
            stats.syncedProductAssignments++;
        }
        return { id: product.id };
    }

    stats.createdMissingProducts++;
    return prisma.product.create({
        data: {
            departmentId,
            skuCode,
            model: getModel(order, skuCode),
            dimension: normalizeText(order?.Wymiar || order?.['szt.']),
            ...(await getProductAssigneeData(prisma, getAssignee(order))),
            sourceDetails: {
                createdBy: 'map-braki-order-store-to-shortages',
                source: 'legacy-braki-order',
            },
        },
        select: { id: true },
    }).then((createdProduct) => {
        if (getAssignee(order)) stats.syncedProductAssignments++;
        return createdProduct;
    });
}

async function findLaserByName(name) {
    const laserName = normalizeText(name);
    if (isEmptyLaserName(laserName)) return null;

    return prisma.laser.findUnique({
        where: { name: laserName },
        select: { id: true },
    });
}

async function getOrderStores() {
    return prisma.orderStore.findMany({
        where: {
            OR: [
                { tab: 'braki_orders' },
                { tab: { startsWith: 'braki_orders_' } },
            ],
        },
        select: { tab: true, data: true },
        orderBy: { tab: 'asc' },
    });
}

async function getArchivedBrakiOrders() {
    const row = await prisma.brakiArchiveOrdersStore.findFirst({
        select: { data: true },
    });
    return parseJsonArray(row?.data);
}

async function upsertShortage({ departmentSlug, order, source, isArchived, prefix, index }, stats) {
    const department = await getOrCreateDepartment(departmentSlug);
    const product = await getOrCreateProduct(department.id, order, stats);
    if (!product) return;
    const laser = await findLaserByName(getLaserName(order));

    const shortageId = getShortageId(order, prefix, index);
    const laserData = { laserId: laser?.id || null };
    await prisma.brakiShortage.upsert({
        where: { shortageId },
        create: {
            departmentId: department.id,
            productId: product.id,
            ...laserData,
            shortageId,
            quantity: parseQuantity(order),
            reason: normalizeText(order?.reason || order?.Powod || order?.Uwagi) || 'Brak na magazynie',
            source,
            orderId: normalizeText(order?.orderId) || shortageId,
            timestamp: getTimestamp(order),
            createdBy: getCreatedBy(order),
            createdByNick: getCreatedByNick(order),
            status: getStatus(order, isArchived),
            isArchived,
            archivedAt: getArchivedAt(order, isArchived),
        },
        update: {
            departmentId: department.id,
            productId: product.id,
            ...laserData,
            quantity: parseQuantity(order),
            reason: normalizeText(order?.reason || order?.Powod || order?.Uwagi) || 'Brak na magazynie',
            source,
            orderId: normalizeText(order?.orderId) || shortageId,
            timestamp: getTimestamp(order),
            createdBy: getCreatedBy(order),
            createdByNick: getCreatedByNick(order),
            status: getStatus(order, isArchived),
            isArchived,
            archivedAt: getArchivedAt(order, isArchived),
        },
    });
    stats.shortages++;
}

async function mapActiveShortages(stats) {
    const stores = await getOrderStores();

    for (const store of stores) {
        const departmentSlug = getDepartmentFromTab(store.tab);
        if (!departmentSlug) continue;

        const orders = parseJsonArray(store.data);
        for (const [index, order] of orders.entries()) {
            await upsertShortage({
                departmentSlug,
                order,
                source: 'legacy-braki-orders',
                isArchived: false,
                prefix: store.tab,
                index,
            }, stats);
        }
    }
}

async function mapArchivedShortages(stats) {
    const archivedOrders = await getArchivedBrakiOrders();

    for (const [index, order] of archivedOrders.entries()) {
        const departmentSlug =
            normalizeText(order?.department || order?.dept)?.toLowerCase() ||
            DEFAULT_DEPARTMENT;

        await upsertShortage({
            departmentSlug,
            order,
            source: 'legacy-braki-archive',
            isArchived: true,
            prefix: 'braki_archive_orders',
            index,
        }, stats);
    }
}

async function resetShortages() {
    await prisma.brakiShortage.deleteMany({});
}

async function main() {
    const shouldReset = process.argv.includes('--reset-braki-shortages');
    const stats = {
        shortages: 0,
        createdMissingProducts: 0,
        syncedProductAssignments: 0,
        skippedNoSku: 0,
    };

    if (shouldReset) {
        console.log('Resetting relational braki_shortages...');
        await resetShortages();
    }

    await mapActiveShortages(stats);
    await mapArchivedShortages(stats);

    console.log(`
Relational braki mapper finished.
Shortages mapped:          ${stats.shortages}
Missing products created:  ${stats.createdMissingProducts}
Product assignments sync:  ${stats.syncedProductAssignments}
Items skipped - no SKU:    ${stats.skippedNoSku}
`);
}

main()
    .catch((error) => {
        console.error(error);
        process.exitCode = 1;
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
