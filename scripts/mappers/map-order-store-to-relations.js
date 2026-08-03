require('dotenv').config();

const { prisma } = require('../../src/config/prisma');
const { getProductAssigneeData } = require('../../src/modules/products/product-assignee.mapper');
const {
    ORDER_ITEM_STATUS,
    ORDER_STATUS,
    toOrderItemStatusCode,
    toOrderStatusCode,
} = require('../../src/shared/constants/statuses.constants');

const DEFAULT_DEPARTMENT = 'progi';
const DEPARTMENT_SHORTCUTS = {
    progi: 'P',
    blotniki: 'B',
    ss: 'S',
    opaski: 'O',
};
const contractorCache = new Map();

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

function parseJsonObjectOrArray(value) {
    if (!value) return null;
    try {
        return JSON.parse(value);
    } catch (error) {
        return null;
    }
}

function parseNumber(value) {
    if (value === null || value === undefined || value === '') return null;
    const number = Number(String(value).replace(',', '.'));
    return Number.isFinite(number) ? number : null;
}

function parseBoolean(value) {
    if (value === true || value === 1 || value === '1') return true;
    if (typeof value === 'string') {
        const normalized = value.trim().toLowerCase();
        return normalized === 'true' || normalized === 'tak' || normalized === 'yes';
    }
    return false;
}

function pickValue(source, keys) {
    if (!source) return undefined;
    for (const key of keys) {
        if (source[key] !== null && source[key] !== undefined && source[key] !== '') {
            return source[key];
        }
    }
    return undefined;
}

function parseQuantity(item) {
    const value = pickValue(item, ['Ilo\u015b\u0107', 'Ilosc', 'Sztuki', 'quantity', 'qty']) ?? 0;
    const quantity = Number.parseInt(String(value).replace(',', '.'), 10);
    return Number.isFinite(quantity) ? quantity : 0;
}

function parseLegacyDate(value) {
    if (!value) return null;
    if (typeof value === 'number') {
        const date = new Date(value);
        return Number.isNaN(date.getTime()) ? null : date;
    }

    const text = String(value).trim();
    if (!text) return null;

    if (/^\d+$/.test(text)) {
        const date = new Date(Number(text));
        return Number.isNaN(date.getTime()) ? null : date;
    }

    const polishDate = text.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
    if (polishDate) {
        const date = new Date(
            Number(polishDate[3]),
            Number(polishDate[2]) - 1,
            Number(polishDate[1]),
        );
        return Number.isNaN(date.getTime()) ? null : date;
    }

    const dashDate = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    if (dashDate) {
        const date = new Date(
            Number(dashDate[1]),
            Number(dashDate[2]) - 1,
            Number(dashDate[3]),
        );
        return Number.isNaN(date.getTime()) ? null : date;
    }

    const date = new Date(text);
    return Number.isNaN(date.getTime()) ? null : date;
}

function stripUndefined(record) {
    return Object.fromEntries(Object.entries(record).filter(([, value]) => value !== undefined));
}

function getOrderName(order) {
    return (
        normalizeText(order?.name) ||
        normalizeText(order?.Nazwa) ||
        normalizeText(order?.Model) ||
        normalizeText(order?.company) ||
        null
    );
}

function getCompany(order) {
    return normalizeText(order?.company) || normalizeText(order?.Kontrahent) || null;
}

function getItemSku(item) {
    return normalizeSku(pickValue(item, ['SKU', 'sku', 'Kod', 'productSKU', 'skuCode']));
}

function getItemModel(item, skuCode) {
    return (
        normalizeText(item?.Model) ||
        normalizeText(item?.model) ||
        normalizeText(item?.Nazwa) ||
        normalizeText(item?.name) ||
        skuCode
    );
}

function getItemStatus(item) {
    return normalizeText(item?.Status || item?.status);
}

function getItemAssignee(item) {
    return normalizeText(item?.assignedTo || item?.['Do kogo'] || item?.doKogo);
}

function getItemLaser(item) {
    return normalizeText(item?.Laser || item?.laser);
}

function isEmptyLaserName(value) {
    const laserName = normalizeText(value);
    if (!laserName) return true;
    return ['brak', '--', '-- brak --'].includes(laserName.toLowerCase());
}

function getItemPalletName(item) {
    return normalizeText(item?.Paleta || item?.pallet || item?.palletName);
}

function getPalletName(pallet, fallbackName) {
    return normalizeText(pallet?.name || pallet?.id || pallet?.Nazwa || fallbackName);
}

function getPalletMetadata(pallet) {
    if (!pallet || typeof pallet !== 'object') return undefined;

    const knownKeys = new Set([
        'id',
        'name',
        'Nazwa',
        'status',
        'finishedAt',
        'finished_at',
        'type',
        'weight',
        'extraWeight',
        'ready',
        'sortOrder',
    ]);
    const metadata = Object.fromEntries(
        Object.entries(pallet).filter(([key]) => !knownKeys.has(key)),
    );

    return Object.keys(metadata).length ? metadata : undefined;
}

function getPalletData(pallet, { name, sortOrder } = {}) {
    return stripUndefined({
        name,
        type: normalizeText(pallet?.type || pallet?.Typ),
        weight: parseNumber(pallet?.weight || pallet?.Waga),
        extraWeight: parseNumber(pallet?.extraWeight || pallet?.extra_weight || pallet?.DodatkowaWaga),
        ready: parseBoolean(pallet?.ready),
        finishedAt: getPalletFinishedAt(pallet),
        sortOrder: Number.isFinite(Number(pallet?.sortOrder)) ? Number(pallet.sortOrder) : sortOrder,
        metadata: getPalletMetadata(pallet),
    });
}

function getPalletFinishedAt(pallet) {
    const finishedAt = parseLegacyDate(pallet?.finishedAt || pallet?.finished_at);
    if (finishedAt) return finishedAt;
    const status = normalizeText(pallet?.status || pallet?.Status);
    return status === 'Gotowe' ? new Date() : null;
}

function getItemFinishedAt(item) {
    const finishedAt = parseLegacyDate(item?.finishedAt || item?.['Data Gotowe']);
    if (finishedAt) return finishedAt;
    return toOrderItemStatusCode(getItemStatus(item)) === ORDER_ITEM_STATUS.DONE ? new Date() : null;
}

function getLegacyId(item, prefix, index) {
    return (
        normalizeText(item?.id) ||
        normalizeText(item?.orderId) ||
        normalizeText(item?.legacyId) ||
        `${prefix}_${index + 1}`
    );
}

function collectPalletRecords(items, palletsData) {
    const records = new Map();

    items.forEach((item) => {
        const name = getItemPalletName(item);
        if (name && !records.has(name)) records.set(name, { name });
    });

    if (Array.isArray(palletsData)) {
        palletsData.forEach((pallet, index) => {
            const name = getPalletName(pallet);
            if (name) records.set(name, getPalletData(pallet, { name, sortOrder: index }));
        });
    } else if (palletsData && typeof palletsData === 'object') {
        Object.entries(palletsData).forEach(([key, pallet], index) => {
            const name = getPalletName(pallet, key);
            if (name) records.set(name, getPalletData(pallet, { name, sortOrder: index }));
        });
    }

    return records;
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

async function getContractorsByName() {
    if (contractorCache.has('shared')) return contractorCache.get('shared');

    const contractors = await prisma.orderContractor.findMany({
        where: {
            active: true,
        },
        select: {
            id: true,
            name: true,
        },
    });
    const contractorsByName = new Map(
        contractors.map((contractor) => [contractor.name.trim().toLowerCase(), contractor]),
    );
    contractorCache.set('shared', contractorsByName);
    return contractorsByName;
}

async function findContractorByName(companyName) {
    const normalizedName = normalizeText(companyName)?.toLowerCase();
    if (!normalizedName) return null;
    const contractorsByName = await getContractorsByName();
    return contractorsByName.get(normalizedName) || null;
}

async function getSingleStoreData(delegateName) {
    const row = await prisma[delegateName].findFirst({
        select: { data: true },
    });
    return parseJsonArray(row?.data);
}

async function getOrderItemsFromStore(tab) {
    const row = await prisma.orderStore.findFirst({
        where: { tab },
        select: { data: true },
    });
    return parseJsonArray(row?.data);
}

async function getPalletsFromStore(tab) {
    const row = await prisma.palletStore.findFirst({
        where: { tab },
        select: { data: true },
    });
    return parseJsonObjectOrArray(row?.data);
}

async function getOrCreateProduct(departmentId, item, stats) {
    const skuCode = getItemSku(item);
    if (!skuCode) {
        stats.skippedNoSku++;
        return null;
    }

    const existing = await prisma.product.findUnique({
        where: { skuCode },
        select: { id: true, assignedToId: true },
    });
    if (existing) {
        const assignedTo = getItemAssignee(item);
        if (assignedTo && !existing.assignedToId) {
            await prisma.product.update({
                where: { id: existing.id },
                data: await getProductAssigneeData(prisma, assignedTo),
            });
            stats.syncedProductAssignments++;
        }
        return { id: existing.id };
    }

    stats.createdMissingProducts++;
    return prisma.product.create({
        data: {
            departmentId,
            skuCode,
            model: getItemModel(item, skuCode),
            dimension: normalizeText(item?.['szt.']) || null,
            weightKg: parseNumber(item?.Waga || item?.WagaKG),
            ...(await getProductAssigneeData(prisma, getItemAssignee(item))),
            isSs: Boolean(item?.ss),
            manufacturing: item?.Wytwarzanie || undefined,
            sourceDetails: {
                createdBy: 'map-order-store-to-relations',
                source: 'legacy-order-item',
            },
        },
        select: { id: true },
    }).then((product) => {
        if (getItemAssignee(item)) stats.syncedProductAssignments++;
        return product;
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

async function recreateOrderChildren(order, items, palletsData, stats) {
    await prisma.orderItem.deleteMany({ where: { orderId: order.id } });
    await prisma.orderPallet.deleteMany({ where: { orderId: order.id } });

    const palletByName = new Map();
    const palletRecords = collectPalletRecords(items, palletsData);

    for (const [index, [name, palletData]] of [...palletRecords.entries()].entries()) {
        const pallet = await prisma.orderPallet.create({
            data: {
                orderId: order.id,
                ...palletData,
                name,
                sortOrder: index,
            },
            select: { id: true, name: true },
        });
        palletByName.set(pallet.name, pallet.id);
        stats.pallets++;
    }

    for (const [index, item] of items.entries()) {
        const product = await getOrCreateProduct(order.departmentId, item, stats);
        if (!product) continue;
        const laser = await findLaserByName(getItemLaser(item));

        await prisma.orderItem.create({
            data: {
                orderId: order.id,
                productId: product.id,
                palletId: palletByName.get(getItemPalletName(item)) || undefined,
                quantity: parseQuantity(item),
                status: toOrderItemStatusCode(getItemStatus(item)),
                finishedAt: getItemFinishedAt(item),
                laserId: laser?.id,
                sortOrder: index,
            },
        });
        stats.items++;
    }
}

async function upsertOrder({
    legacyTab,
    legacyId,
    type,
    departmentSlug,
    header,
    items,
    palletsData,
    isArchived,
}, stats) {
    const department = await getOrCreateDepartment(departmentSlug);
    const createdAt = parseLegacyDate(header?.createdAt || header?.archivedAtTimestamp);
    const contractor = await findContractorByName(getCompany(header));

    const orderData = stripUndefined({
        legacyTab,
        legacyId,
        type,
        departmentId: department.id,
        contractorId: contractor?.id,
        name: getOrderName(header),
        company: contractor?.name || getCompany(header),
        status: toOrderStatusCode(
            header?.status || header?.Status || header?.magazynStatus,
            isArchived ? ORDER_STATUS.ARCHIVED : ORDER_STATUS.ACTIVE,
        ),
        isArchived: Boolean(isArchived),
        dateFrom: parseLegacyDate(header?.dateFrom),
        dateTo: parseLegacyDate(header?.dateTo),
        createdBy: normalizeText(header?.createdBy || header?.createdByNick),
        ...(createdAt ? { createdAt } : {}),
    });

    const order = await prisma.order.upsert({
        where: {
            legacyTab_legacyId_type: {
                legacyTab,
                legacyId,
                type,
            },
        },
        create: orderData,
        update: {
            departmentId: orderData.departmentId,
            contractorId: orderData.contractorId || null,
            name: orderData.name,
            company: orderData.company,
            status: orderData.status,
            isArchived: orderData.isArchived,
            dateFrom: orderData.dateFrom,
            dateTo: orderData.dateTo,
            createdBy: orderData.createdBy,
        },
        select: { id: true, departmentId: true },
    });

    await recreateOrderChildren(order, items, palletsData, stats);
    stats.orders++;
}

async function mapStandardOrders({ delegateName, legacyTab, type, isArchived }, stats) {
    const orders = await getSingleStoreData(delegateName);

    for (const [index, header] of orders.entries()) {
        const legacyId = getLegacyId(header, legacyTab, index);
        const items = await getOrderItemsFromStore(legacyId);
        const palletsData = await getPalletsFromStore(legacyId);

        await upsertOrder({
            legacyTab,
            legacyId,
            type,
            departmentSlug: DEFAULT_DEPARTMENT,
            header,
            items,
            palletsData,
            isArchived,
        }, stats);
    }
}

async function resetRelationalOrders() {
    await prisma.orderItem.deleteMany({});
    await prisma.orderPallet.deleteMany({});
    await prisma.order.deleteMany({});
}

async function main() {
    const shouldReset = process.argv.includes('--reset-relational-orders');
    const stats = {
        orders: 0,
        items: 0,
        pallets: 0,
        createdMissingProducts: 0,
        syncedProductAssignments: 0,
        skippedNoSku: 0,
    };

    if (shouldReset) {
        console.log('Resetting relational order tables...');
        await resetRelationalOrders();
    }

    await mapStandardOrders({
        delegateName: 'ordersListStore',
        legacyTab: 'orders_list',
        type: 'standard',
        isArchived: false,
    }, stats);

    await mapStandardOrders({
        delegateName: 'archiveOrdersStore',
        legacyTab: 'archive_orders',
        type: 'standard',
        isArchived: true,
    }, stats);

    console.log(`
Relational order mapper finished.
Orders mapped:             ${stats.orders}
Order items mapped:        ${stats.items}
Pallets mapped:            ${stats.pallets}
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
