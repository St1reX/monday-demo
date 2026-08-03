const DEFAULT_DEPARTMENT = 'progi';
const { getProductAssigneeName } = require('../../products/product-assignee.mapper');

function normalizeText(value) {
    if (value === null || value === undefined) return null;
    const normalized = String(value).trim();
    return normalized.length ? normalized : null;
}

function parseNumber(value) {
    if (value === null || value === undefined || value === '') return null;
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
}

function stripUndefined(record) {
    return Object.fromEntries(Object.entries(record).filter(([, value]) => value !== undefined));
}

function getPalletName(pallet, fallbackName) {
    return normalizeText(pallet?.name || pallet?.id || fallbackName);
}

function getPalletMetadata(pallet) {
    if (!pallet || typeof pallet !== 'object') return undefined;

    const knownKeys = new Set(['id', 'name', 'osoba', 'items', 'sortOrder']);
    const metadata = Object.fromEntries(
        Object.entries(pallet).filter(([key]) => !knownKeys.has(key)),
    );

    return Object.keys(metadata).length ? metadata : undefined;
}

function getItemPayload(item) {
    if (!item || typeof item !== 'object') return undefined;

    const relationalKeys = new Set([
        'idx',
        'orderId',
        'model',
        'sku',
        'SKU',
        'quantity',
        'osoba',
        'previousStatus',
    ]);
    const payload = Object.fromEntries(
        Object.entries(item).filter(([key]) => !relationalKeys.has(key)),
    );

    return Object.keys(payload).length ? payload : undefined;
}

function toLegacyCuttingPallet(pallet) {
    return {
        id: pallet.legacyId || `cutting_pallet_${pallet.id}`,
        name: pallet.name,
        osoba: pallet.person || '',
        ...(pallet.metadata && typeof pallet.metadata === 'object' ? pallet.metadata : {}),
        items: pallet.items.map((item) => ({
            ...(item.payload && typeof item.payload === 'object' ? item.payload : {}),
            idx: item.sourceIndex ?? item.payload?.idx,
            orderId: item.legacyItemId || item.payload?.orderId || '',
            model: item.orderItem?.product?.model || item.payload?.model || '',
            sku: item.orderItem?.product?.skuCode || item.payload?.sku || '',
            quantity: item.orderItem?.quantity ?? item.payload?.quantity ?? 0,
            osoba: getProductAssigneeName(item.orderItem?.product) || item.payload?.osoba || '',
            previousStatus: item.previousStatus || item.payload?.previousStatus || '',
        })),
    };
}

function createRelationalCuttingPalletsService({ db }) {
    async function getDepartment(departmentSlug = DEFAULT_DEPARTMENT) {
        const slug = normalizeText(departmentSlug)?.toLowerCase() || DEFAULT_DEPARTMENT;
        const department = await db.prisma.department.findUnique({
            where: { slug },
            select: { id: true, slug: true },
        });
        if (!department) throw new Error(`Department not found: ${slug}`);
        return department;
    }

    async function findOrder(tab) {
        const legacyId = normalizeText(tab);
        if (!legacyId) return null;

        return db.prisma.order.findFirst({
            where: {
                legacyId,
                type: 'standard',
                isArchived: false,
            },
            include: {
                department: { select: { id: true, slug: true } },
                items: {
                    include: {
                        product: { include: { assignedTo: { select: { username: true } } } },
                    },
                },
            },
        });
    }

    function resolveOrderItem(order, item) {
        if (!order) return null;

        const legacyItemId = normalizeText(item?.orderId);
        if (legacyItemId) {
            const exactItem = order.items.find((orderItem) => String(orderItem.id) === legacyItemId);
            if (exactItem) return exactItem;
        }

        const sourceIndex = parseNumber(item?.idx);
        if (sourceIndex !== null) {
            return (
                order.items.find((orderItem) => orderItem.sortOrder === sourceIndex) ||
                order.items[sourceIndex] ||
                null
            );
        }

        const sku = normalizeText(item?.sku || item?.SKU)?.toUpperCase();
        if (!sku) return null;
        return order.items.find((orderItem) => orderItem.product.skuCode === sku) || null;
    }

    async function list(tab) {
        const pallets = await db.prisma.cuttingPallet.findMany({
            where: { legacyTab: String(tab || 'default') },
            orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
            include: {
                items: {
                    orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
                    include: {
                        orderItem: {
                            include: {
                                product: { include: { assignedTo: { select: { username: true } } } },
                            },
                        },
                    },
                },
            },
        });

        return pallets.map(toLegacyCuttingPallet);
    }

    async function replace(tab, pallets) {
        const legacyTab = String(tab || 'default');
        const order = await findOrder(legacyTab);
        const department = order?.department || await getDepartment(DEFAULT_DEPARTMENT);
        const incomingNames = [];

        for (const [index, pallet] of (Array.isArray(pallets) ? pallets : []).entries()) {
            const name = getPalletName(pallet, `Paleta ${index + 1}`);
            if (!name) continue;
            incomingNames.push(name);

            const savedPallet = await db.prisma.cuttingPallet.upsert({
                where: {
                    legacyTab_name: {
                        legacyTab,
                        name,
                    },
                },
                create: stripUndefined({
                    legacyId: normalizeText(pallet?.id),
                    legacyTab,
                    orderId: order?.id,
                    departmentId: department.id,
                    name,
                    person: normalizeText(pallet?.osoba),
                    sortOrder: index,
                    metadata: getPalletMetadata(pallet),
                }),
                update: stripUndefined({
                    legacyId: normalizeText(pallet?.id),
                    orderId: order?.id,
                    departmentId: department.id,
                    person: normalizeText(pallet?.osoba),
                    sortOrder: index,
                    metadata: getPalletMetadata(pallet),
                }),
                select: { id: true },
            });

            await db.prisma.cuttingPalletItem.deleteMany({
                where: { cuttingPalletId: savedPallet.id },
            });

            for (const [itemIndex, item] of (Array.isArray(pallet?.items) ? pallet.items : []).entries()) {
                const orderItem = resolveOrderItem(order, item);

                await db.prisma.cuttingPalletItem.create({
                    data: stripUndefined({
                        cuttingPalletId: savedPallet.id,
                        orderItemId: orderItem?.id,
                        legacyItemId: normalizeText(item?.orderId),
                        sourceIndex: parseNumber(item?.idx),
                        previousStatus: normalizeText(item?.previousStatus),
                        payload: getItemPayload(item),
                        sortOrder: itemIndex,
                    }),
                });
            }
        }

        await db.prisma.cuttingPallet.deleteMany({
            where: {
                legacyTab,
                name: { notIn: incomingNames },
            },
        });
    }

    return {
        list,
        replace,
    };
}

module.exports = createRelationalCuttingPalletsService;
