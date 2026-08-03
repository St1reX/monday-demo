const DEFAULT_DEPARTMENT = 'progi';
const LASER_CUT_STATUS_CODE = 'LASER_CUT';
const {
    DEPARTMENT_ORDER_STATUS,
    ORDER_ITEM_STATUS,
    PALLET_STATUS,
    WAREHOUSE_ORDER_STATUS,
    WAREHOUSE_ORDER_ITEM_STATUS,
    toOrderItemStatusCode,
} = require('../../../shared/constants/statuses.constants');
const {
    STATUS_SCOPE,
    createWorkflowStatusesService,
    getStatusCode,
    getStatusLabel,
} = require('../../statuses/workflow-statuses.service');
const {
    getProductAssigneeData,
    getProductAssigneeName,
} = require('../../products/product-assignee.mapper');

function normalizeText(value) {
    if (value === null || value === undefined) return null;
    const normalized = String(value).trim();
    return normalized.length ? normalized : null;
}

function normalizeSku(value) {
    return normalizeText(value)?.toUpperCase() || null;
}

function parseQuantity(item) {
    const value =
        item?.['Ilo\u015b\u0107'] ??
        item?.Ilosc ??
        item?.Sztuki ??
        item?.quantity ??
        item?.qty ??
        0;
    const quantity = Number.parseInt(String(value).replace(',', '.'), 10);
    return Number.isFinite(quantity) ? quantity : 0;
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

function parseOptionalInteger(value) {
    if (value === undefined) return undefined;
    if (value === null || value === '') return null;
    const parsed = Number.parseInt(value, 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
}

function parseDate(value) {
    if (!value) return null;
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
}

function stripUndefined(record) {
    return Object.fromEntries(Object.entries(record).filter(([, value]) => value !== undefined));
}

function normalizeTabLookup(value) {
    return normalizeText(value)?.replace(/\s+/g, '_').toLowerCase() || null;
}

function normalizeDepartmentSlug(value) {
    return normalizeText(value)?.toLowerCase() || DEFAULT_DEPARTMENT;
}

function getLegacyOrderName(order) {
    return normalizeText(order?.name) || normalizeText(order?.Nazwa) || normalizeText(order?.Model);
}

function getLegacyCompany(order) {
    return normalizeText(order?.company) || normalizeText(order?.Kontrahent);
}

function getLegacySku(item) {
    return normalizeSku(item?.SKU || item?.sku || item?.Kod || item?.productSKU || item?.skuCode);
}

function getLegacyModel(item, skuCode) {
    return (
        normalizeText(item?.Model) ||
        normalizeText(item?.model) ||
        normalizeText(item?.Nazwa) ||
        normalizeText(item?.name) ||
        skuCode
    );
}

function getLegacyAssignee(item) {
    return normalizeText(item?.assignedTo || item?.['Do kogo'] || item?.doKogo);
}

function getLegacyPalletName(item) {
    return normalizeText(item?.Paleta || item?.pallet || item?.palletName);
}

function getPalletName(pallet, fallbackName) {
    return normalizeText(pallet?.name || pallet?.id || pallet?.Nazwa || fallbackName);
}

function getLegacyPalletStatus(pallet) {
    const status = normalizeText(pallet?.statusCode || pallet?.status || pallet?.Status);
    if (status) return status;
    return parseBoolean(pallet?.ready) ? PALLET_STATUS.WAITING_FOR_DRIVER_PICKUP : PALLET_STATUS.IN_PROGRESS;
}

function isPalletStatusLocked(statusCode) {
    return statusCode && statusCode !== PALLET_STATUS.IN_PROGRESS;
}

function isPalletLocked(pallet) {
    return isPalletStatusLocked(getStatusCode(pallet));
}

function isPalletReadyForWarehouse(pallet) {
    return isPalletStatusLocked(getStatusCode(pallet));
}

function getPalletMetadata(pallet) {
    if (!pallet || typeof pallet !== 'object') return undefined;

    const knownKeys = new Set([
        'id',
        'name',
        'Nazwa',
        'status',
        'statusCode',
        'statusLabel',
        'statusColor',
        'finishedAt',
        'finished_at',
        'readyForTransportAt',
        'ready_for_transport_at',
        'readyAt',
        'ready_at',
        'pickedUpAt',
        'picked_up_at',
        'deliveredAt',
        'delivered_at',
        'pickedUpBy',
        'picked_up_by',
        'deliveredBy',
        'delivered_by',
        'type',
        'weight',
        'extraWeight',
        'owner',
        'ownerName',
        'ownerUserId',
        'owner_user_id',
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
        ownerUserId: parseOptionalInteger(pallet?.ownerUserId ?? pallet?.owner_user_id),
        statusCode: getLegacyPalletStatus(pallet),
        ready: pallet?.ready === undefined ? undefined : parseBoolean(pallet.ready),
        readyForTransportAt: parseDate(
            pallet?.readyForTransportAt ||
            pallet?.ready_for_transport_at ||
            pallet?.readyAt ||
            pallet?.ready_at,
        ),
        pickedUpAt: parseDate(pallet?.pickedUpAt || pallet?.picked_up_at),
        deliveredAt: parseDate(pallet?.deliveredAt || pallet?.delivered_at),
        finishedAt: getPalletFinishedAt(pallet),
        sortOrder: Number.isFinite(Number(pallet?.sortOrder)) ? Number(pallet.sortOrder) : sortOrder,
        metadata: getPalletMetadata(pallet),
    });
}

function getPalletOwnerName(pallet) {
    return normalizeText(pallet?.owner || pallet?.ownerName || pallet?.ownerUsername);
}

function getLegacyStatus(item) {
    return normalizeText(item?.StatusCode || item?.statusCode || item?.Status || item?.status);
}

function getLegacyLaser(item) {
    return normalizeText(item?.Laser || item?.laser);
}

function getLegacyLaserStatus(item) {
    return normalizeText(item?.LaserStatusCode || item?.laserStatus)?.toUpperCase() || 'LASER_WAITING';
}

function getLegacyFinishedAt(item) {
    const finishedAt = parseDate(item?.finishedAt || item?.['Data Gotowe']);
    if (finishedAt) return finishedAt;
    const status = toOrderItemStatusCode(getLegacyStatus(item));
    return [ORDER_ITEM_STATUS.DONE, ORDER_ITEM_STATUS.PACKED].includes(status) ? new Date() : null;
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

function isDepartmentItemCompleted(item, departmentSlug) {
    if (item?.workflowStatus?.isTerminal) return true;
    return getStatusCode(item) === getReadyItemStatusForDepartment(departmentSlug);
}

function getLegacyFinishedByName(item) {
    return normalizeText(item?.finishedBy || item?.['Gotowe przez'] || item?.completedBy);
}

function getPalletFinishedAt(pallet) {
    const finishedAt = parseDate(pallet?.finishedAt || pallet?.finished_at);
    if (finishedAt) return finishedAt;
    return isPalletStatusLocked(getLegacyPalletStatus(pallet)) ? new Date() : null;
}

function isEmptyLaserName(value) {
    const laserName = normalizeText(value);
    if (!laserName) return true;
    return ['brak', '--', '-- brak --'].includes(laserName.toLowerCase());
}

function getLegacyItemIndex(itemId) {
    const text = normalizeText(itemId);
    if (!text) return null;

    const migratedIndex = text.match(/^migrated-\d+-(\d+)$/);
    if (migratedIndex) return Number.parseInt(migratedIndex[1], 10);

    const number = Number.parseInt(text, 10);
    return Number.isFinite(number) ? number : null;
}

function toLegacyDate(value) {
    if (!value) return undefined;
    if (value instanceof Date) {
        const year = value.getFullYear();
        const month = String(value.getMonth() + 1).padStart(2, '0');
        const day = String(value.getDate()).padStart(2, '0');
        return `${year}-${month}-${day}`;
    }
    const normalized = String(value);
    return normalized.includes('T') ? normalized.slice(0, 10) : normalized;
}

function toLegacyDateTime(value) {
    if (!value) return undefined;
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return undefined;

    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    const hour = String(date.getHours()).padStart(2, '0');
    const minute = String(date.getMinutes()).padStart(2, '0');
    return `${year}-${month}-${day} ${hour}:${minute}`;
}

function createRelationalOrdersService({ db, warehouseMailNotifications } = {}) {
    const workflowStatusesService = createWorkflowStatusesService({ db });

    async function resolvePalletStatusId(tx, status) {
        return workflowStatusesService.resolveStatusId(
            tx,
            STATUS_SCOPE.PALLET,
            status,
            { defaultCode: PALLET_STATUS.IN_PROGRESS },
        );
    }

    async function getDepartment(departmentSlug = DEFAULT_DEPARTMENT) {
        const slug = normalizeText(departmentSlug)?.toLowerCase() || DEFAULT_DEPARTMENT;
        const department = await db.prisma.department.findUnique({
            where: { slug },
            select: { id: true, slug: true },
        });
        if (!department) throw new Error(`Department not found: ${slug}`);
        return department;
    }

    function palletScopeForOrder(order) {
        return stripUndefined({
            warehouseOrderId: order.sourceWarehouseOrderId || null,
            ownerDepartmentId: order.departmentId || null,
        });
    }

    function isOwnDepartmentPallet(order, pallet) {
        return (
            Number(pallet?.ownerDepartmentId) === Number(order?.departmentId) &&
            (
                (!order?.sourceWarehouseOrderId && !pallet?.warehouseOrderId) ||
                Number(pallet?.warehouseOrderId) === Number(order?.sourceWarehouseOrderId)
            )
        );
    }

    function visiblePalletWhere(order) {
        const filters = [
            { assignments: { some: { orderId: order.id } } },
        ];

        if (order.sourceWarehouseOrderId) {
            filters.push({
                warehouseOrderId: order.sourceWarehouseOrderId,
                ownerDepartmentId: order.departmentId,
            });
        }

        return { OR: filters };
    }

    async function loadVisiblePallets(order, tx = db.prisma) {
        const pallets = await tx.pallet.findMany({
            where: visiblePalletWhere(order),
            include: {
                ownerUser: { select: { id: true, username: true } },
                pickedUpBy: { select: { id: true, username: true } },
                deliveredBy: { select: { id: true, username: true } },
                workflowStatus: true,
            },
            orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
        });
        const byId = new Map();
        pallets.forEach((pallet) => byId.set(pallet.id, pallet));
        return [...byId.values()];
    }

    async function ensurePalletAssignedToOrder(palletId, orderId, { assignedById, tx = db.prisma } = {}) {
        await tx.palletOrderAssignment.upsert({
            where: {
                palletId_orderId: {
                    palletId,
                    orderId,
                },
            },
            create: stripUndefined({
                palletId,
                orderId,
                assignedById,
            }),
            update: stripUndefined({
                assignedById,
            }),
        });
    }

    async function findVisiblePalletByName(order, name, tx = db.prisma) {
        const pallets = await loadVisiblePallets(order, tx);
        return pallets.find((pallet) => pallet.name === name) || null;
    }

    async function findOrCreatePalletForOrder(order, palletData, { assignedById, tx = db.prisma } = {}) {
        const name = normalizeText(palletData?.name);
        if (!name) return null;

        const existing = await findVisiblePalletByName(order, name, tx);
        if (existing) {
            if (isPalletLocked(existing)) {
                await ensurePalletAssignedToOrder(existing.id, order.id, { assignedById, tx });
                return existing;
            }
            await tx.pallet.update({
                where: { id: existing.id },
                data: stripUndefined({
                    ...palletData,
                    name,
                }),
            });
            await ensurePalletAssignedToOrder(existing.id, order.id, { assignedById, tx });
            return existing;
        }

        const created = await tx.pallet.create({
            data: {
                ...palletScopeForOrder(order),
                ...palletData,
                name,
            },
            select: { id: true, name: true },
        });
        await ensurePalletAssignedToOrder(created.id, order.id, { assignedById, tx });
        return created;
    }

    async function findAvailableSourceWarehouseItem(order, product, item) {
        if (!order.sourceWarehouseOrderId || !product?.id) return null;
        return db.prisma.warehouseOrderItem.findFirst({
            where: {
                warehouseOrderId: order.sourceWarehouseOrderId,
                productId: product.id,
                quantity: parseQuantity(item),
                departmentOrderItems: { none: {} },
                workflowStatus: {
                    code: {
                        in: [
                            WAREHOUSE_ORDER_ITEM_STATUS.IN_PRODUCTION,
                            WAREHOUSE_ORDER_ITEM_STATUS.PRODUCTION_READY,
                        ],
                    },
                },
            },
            orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
        });
    }

    async function findOrCreateSourceWarehouseItemForDepartmentItem(order, product, item, index) {
        if (!order.sourceWarehouseOrderId || !product?.id) return null;

        const existing = await findAvailableSourceWarehouseItem(order, product, item);
        if (existing) return { item: existing, created: false };

        const statusId = await workflowStatusesService.resolveStatusId(
            db.prisma,
            STATUS_SCOPE.WAREHOUSE_ITEM,
            WAREHOUSE_ORDER_ITEM_STATUS.IN_PRODUCTION,
        );
        const lastItem = await db.prisma.warehouseOrderItem.findFirst({
            where: { warehouseOrderId: order.sourceWarehouseOrderId },
            orderBy: [{ sortOrder: 'desc' }, { id: 'desc' }],
            select: { sortOrder: true },
        });
        const sortOrder = Number.isFinite(lastItem?.sortOrder)
            ? lastItem.sortOrder + 1
            : index;

        const created = await db.prisma.warehouseOrderItem.create({
            data: {
                warehouseOrderId: order.sourceWarehouseOrderId,
                productId: product.id,
                quantity: parseQuantity(item),
                statusId,
                sortOrder,
            },
        });
        return { item: created, created: true };
    }

    async function resolvePalletOwnerUserId(pallet, tx = db.prisma) {
        const parsedOwnerUserId = parseOptionalInteger(pallet?.ownerUserId ?? pallet?.owner_user_id);
        if (parsedOwnerUserId !== undefined) return parsedOwnerUserId;

        const ownerName = getPalletOwnerName(pallet);
        if (!ownerName) return parsedOwnerUserId;

        const user = await tx.appUser.findUnique({
            where: { username: ownerName },
            select: { id: true },
        });
        return user?.id;
    }

    async function findOrderByLegacyId(legacyId, { isArchived, department } = {}) {
        const departmentRecord = department ? await getDepartment(department) : null;
        const where = {
            legacyId: String(legacyId),
            type: 'standard',
            ...(departmentRecord ? { departmentId: departmentRecord.id } : {}),
            ...(typeof isArchived === 'boolean' ? { isArchived } : {}),
        };

        const exactOrder = await db.prisma.order.findFirst({
            where,
            orderBy: [{ isArchived: 'asc' }, { id: 'desc' }],
            include: orderInclude(),
        });
        if (exactOrder) return exactOrder;

        const lookupKey = normalizeTabLookup(legacyId);
        if (!lookupKey) return null;

        const candidates = await db.prisma.order.findMany({
            where: {
                type: 'standard',
                ...(departmentRecord ? { departmentId: departmentRecord.id } : {}),
                ...(typeof isArchived === 'boolean' ? { isArchived } : {}),
            },
            orderBy: [{ isArchived: 'asc' }, { id: 'desc' }],
            include: orderInclude(),
        });

        return candidates.find((order) =>
            [order.legacyId, order.name].some((value) => normalizeTabLookup(value) === lookupKey),
        ) || null;
    }

    function orderInclude() {
        return {
            department: { select: { slug: true, name: true } },
            contractor: { select: { name: true } },
            sourceWarehouseOrder: {
                select: {
                    id: true,
                    orderNumber: true,
                    workflowStatus: { select: { code: true, label: true } },
                },
            },
            workflowStatus: true,
            palletAssignments: {
                include: {
                    pallet: {
                        include: {
                            ownerUser: { select: { id: true, username: true } },
                            workflowStatus: true,
                        },
                    },
                },
                orderBy: [{ assignedAt: 'asc' }],
            },
            items: {
                orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
                include: {
                    product: { include: { assignedTo: { select: { username: true } } } },
                    pallet: {
                        include: {
                            ownerUser: { select: { id: true, username: true } },
                            workflowStatus: true,
                        },
                    },
                    laser: true,
                    workflowStatus: true,
                    laserWorkflowStatus: true,
                    finishedBy: { select: { username: true } },
                },
            },
        };
    }

    function getFinishedByData(userId) {
        const finishedById = Number(userId);
        return Number.isFinite(finishedById) && finishedById > 0 ? { finishedById } : { finishedById: null };
    }

    async function resolveFinishedById(item, fallbackUserId) {
        const finishedByName = getLegacyFinishedByName(item);
        if (finishedByName) {
            const user = await db.prisma.appUser.findUnique({
                where: { username: finishedByName },
                select: { id: true },
            });
            if (user) return user.id;
        }

        const fallbackId = Number(fallbackUserId);
        return Number.isFinite(fallbackId) && fallbackId > 0 ? fallbackId : null;
    }

    async function getContractorsByName() {
        const contractors = await db.prisma.orderContractor.findMany({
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
        return contractorsByName;
    }

    async function findContractorByName(companyName) {
        const normalizedName = normalizeText(companyName)?.toLowerCase();
        if (!normalizedName) return null;
        const contractorsByName = await getContractorsByName();
        return contractorsByName.get(normalizedName) || null;
    }

    function toLegacyHeader(order) {
        const departmentSlug = order.department?.slug || DEFAULT_DEPARTMENT;
        const totalOrders = order.items.reduce((sum, item) => sum + (item.quantity || 0), 0);
        const totalCompleted = order.items.reduce(
            (sum, item) => (isDepartmentItemCompleted(item, departmentSlug) ? sum + (item.quantity || 0) : sum),
            0,
        );
        const statusTotals = new Map();
        order.items.forEach((item) => {
            const statusCode = getStatusCode(item) || '__NO_STATUS__';
            const statusLabel = getStatusLabel(item) || 'Bez statusu';
            const quantity = item.quantity || 0;
            const current = statusTotals.get(statusCode) || {
                code: statusCode,
                label: statusLabel,
                color: item.workflowStatus?.color || '#94a3b8',
                quantity: 0,
            };
            current.quantity += quantity;
            statusTotals.set(statusCode, current);
        });
        const statusBreakdown = [...statusTotals.values()]
            .filter((status) => status.quantity > 0)
            .map((status) => ({
                ...status,
                percent: totalOrders > 0 ? Math.round((status.quantity / totalOrders) * 1000) / 10 : 0,
            }))
            .sort((left, right) => right.quantity - left.quantity || left.label.localeCompare(right.label, 'pl'));

        return {
            id: order.legacyId,
            name: order.name,
            Nazwa: order.name,
            company: order.contractor?.name || order.company,
            isArchived: order.isArchived,
            orderStatus: order.workflowStatus?.code || DEPARTMENT_ORDER_STATUS.ACTIVE,
            orderStatusCode: order.workflowStatus?.code || DEPARTMENT_ORDER_STATUS.ACTIVE,
            orderStatusLabel: order.workflowStatus?.label || 'Niegotowe',
            isReadyForWarehouse: order.workflowStatus?.code === DEPARTMENT_ORDER_STATUS.SENT_TO_WAREHOUSE,
            sourceWarehouseOrderId: order.sourceWarehouseOrderId || null,
            sourceWarehouseOrderNumber: order.sourceWarehouseOrder?.orderNumber || '',
            sourceWarehouseOrderStatusCode: order.sourceWarehouseOrder?.workflowStatus?.code || '',
            sourceWarehouseOrderStatusLabel: order.sourceWarehouseOrder?.workflowStatus?.label || '',
            dateFrom: toLegacyDate(order.dateFrom),
            dateTo: toLegacyDate(order.dateTo),
            uwagi: order.notes || '',
            Uwagi: order.notes || '',
            createdBy: order.createdBy,
            createdAt: toLegacyDate(order.createdAt),
            archivedAt: order.isArchived ? toLegacyDate(order.updatedAt) : undefined,
            archivedAtTimestamp: order.isArchived ? order.updatedAt?.getTime?.() : undefined,
            department: departmentSlug,
            departmentName: order.department?.name || departmentSlug,
            totalOrders,
            totalCompleted,
            statusBreakdown,
            progressValue: totalOrders > 0 ? Math.round((totalCompleted / totalOrders) * 100) : 0,
        };
    }

    function warehouseErrorItemInclude() {
        return {
            warehouseOrder: { select: { id: true, orderNumber: true } },
            product: { include: { department: { select: { slug: true, name: true } } } },
            workflowStatus: true,
        };
    }

    function notifyWarehouseItemErrors(items, errorReason) {
        if (!warehouseMailNotifications || !Array.isArray(items) || items.length === 0) return;
        items.filter((item) => getStatusCode(item) !== WAREHOUSE_ORDER_ITEM_STATUS.ERROR).forEach((item) => {
            warehouseMailNotifications.notifyWarehouseItemErrorDetached({
                item: {
                    ...item,
                    errorReason: errorReason || item.errorReason,
                },
            });
        });
    }

    function toLegacyItem(item) {
        const assignedTo = getProductAssigneeName(item.product);
        const dimension = item.product.dimension || '';
        const sourceDetails = item.product.sourceDetails && typeof item.product.sourceDetails === 'object'
            ? { ...item.product.sourceDetails }
            : {};
        const productPhotos = Array.isArray(sourceDetails.productPhotos) ? sourceDetails.productPhotos : [];
        if (item.product.imagePath) {
            sourceDetails.productPhotos = [...new Set([item.product.imagePath, ...productPhotos])];
        }

        return {
            id: String(item.id),
            SKU: item.product.skuCode,
            Model: item.product.model,
            Wymiar: dimension,
            'szt.': dimension,
            Waga: item.product.weightKg || 0,
            'Ilo\u015b\u0107': item.quantity || 0,
            StatusCode: getStatusCode(item),
            Status: getStatusLabel(item),
            'Data Gotowe': toLegacyDate(item.finishedAt) || '',
            finishedAt: item.finishedAt?.toISOString?.() || '',
            finishedAtText: toLegacyDateTime(item.finishedAt) || '',
            'Gotowe przez': item.finishedBy?.username || '',
            finishedBy: item.finishedBy?.username || '',
            Paleta: item.pallet?.name || '',
            Laser: item.laser?.name || '',
            LaserStatusCode: item.laserWorkflowStatus?.code || 'LASER_WAITING',
            Osoba: assignedTo,
            assignedTo,
            'Do kogo': assignedTo,
            ss: item.product.isSs,
            sortOrder: item.sortOrder,
            lastModified: item.updatedAt?.getTime?.() || Date.now(),
            imagePath: item.product.imagePath || '',
            sourceDetails,
            Wytwarzanie: item.product.manufacturing || undefined,
        };
    }

    function getLegacyFieldValue(item, field) {
        if (field === 'Status') return getStatusLabel(item);
        if (field === 'Laser') return item.laser?.name || '';
        if (field === 'assignedTo' || field === 'Do kogo' || field === 'Osoba') {
            return getProductAssigneeName(item.product);
        }
        if (field === 'Ilo\u015b\u0107' || field === 'Ilosc' || field === 'Sztuki') {
            return item.quantity || 0;
        }
        if (field === 'Paleta') return item.pallet?.name || '';
        if (field === 'Wymiar' || field === 'szt.') return item.product.dimension || '';
        return '';
    }

    function toLegacyPallets(order) {
        const directPallets = Array.isArray(order.visiblePallets)
            ? order.visiblePallets
            : (order.palletAssignments || []).map((assignment) => assignment.pallet).filter(Boolean);
        const palletsById = new Map();
        directPallets.forEach((pallet) => palletsById.set(pallet.id, pallet));

        return [...palletsById.values()].map((pallet) => {
            const statusCode = getStatusCode(pallet) || PALLET_STATUS.IN_PROGRESS;
            return {
                id: pallet.name,
                name: pallet.name,
                status: statusCode,
                statusCode,
                statusLabel: getStatusLabel(pallet) || statusCode,
                statusColor: pallet.workflowStatus?.color || '',
                locked: isPalletStatusLocked(statusCode),
                readyForTransportAt: toLegacyDate(pallet.readyForTransportAt) || '',
                pickedUpAt: toLegacyDate(pallet.pickedUpAt) || '',
                deliveredAt: toLegacyDate(pallet.deliveredAt) || '',
                pickedUpBy: pallet.pickedUpBy?.username || '',
                deliveredBy: pallet.deliveredBy?.username || '',
                finishedAt: toLegacyDate(pallet.finishedAt) || '',
                type: pallet.type || '',
                weight: pallet.weight ?? undefined,
                extraWeight: pallet.extraWeight ?? undefined,
                ready: isPalletStatusLocked(statusCode),
                sortOrder: pallet.sortOrder,
                ownerUserId: pallet.ownerUserId || '',
                owner: pallet.ownerUser?.username || '',
                ownerName: pallet.ownerUser?.username || '',
                ...(pallet.metadata && typeof pallet.metadata === 'object' ? pallet.metadata : {}),
            };
        });
    }

    function visibleDepartmentOrderWhere() {
        return {
            OR: [
                { sourceWarehouseOrderId: null },
                {
                    sourceWarehouseOrder: {
                        is: {
                            workflowStatus: {
                                code: { not: WAREHOUSE_ORDER_STATUS.WAITING_FOR_TRANSPORT },
                            },
                        },
                    },
                },
            ],
        };
    }

    async function listHeaders({ isArchived = false, department, statuses, hideWaitingForTransportWarehouseOrders = false } = {}) {
        const departmentRecord = department ? await getDepartment(department) : null;
        const orders = await db.prisma.order.findMany({
            where: {
                type: 'standard',
                isArchived,
                ...(hideWaitingForTransportWarehouseOrders ? visibleDepartmentOrderWhere() : {}),
                ...(Array.isArray(statuses) && statuses.length
                    ? { workflowStatus: { code: { in: statuses } } }
                    : {}),
                ...(departmentRecord ? { departmentId: departmentRecord.id } : {}),
            },
            orderBy: [{ id: 'desc' }],
            include: orderInclude(),
        });
        return orders.map(toLegacyHeader);
    }

    async function getOrderItems(legacyId, options = {}) {
        const order = await findOrderByLegacyId(legacyId, options);
        return order ? order.items.map(toLegacyItem) : [];
    }

    async function getPallets(legacyId, options = {}) {
        const order = await findOrderByLegacyId(legacyId, options);
        if (!order) return [];
        order.visiblePallets = await loadVisiblePallets(order);
        return toLegacyPallets(order);
    }

    async function getOrCreateProduct(departmentId, item) {
        const skuCode = getLegacySku(item);
        if (!skuCode) return null;

        const product = await db.prisma.product.findUnique({
            where: { skuCode },
            select: { id: true },
        });
        if (product) return product;

        return db.prisma.product.create({
            data: {
                departmentId,
                skuCode,
                model: getLegacyModel(item, skuCode),
                dimension: normalizeText(item?.Wymiar || item?.['szt.']),
                weightKg: parseNumber(item?.Waga || item?.WagaKG),
                ...(await getProductAssigneeData(db.prisma, getLegacyAssignee(item))),
                isSs: Boolean(item?.ss),
                manufacturing: item?.Wytwarzanie || undefined,
                sourceDetails: {
                    createdBy: 'relational-orders-service',
                    source: 'legacy-service-save',
                },
            },
            select: { id: true },
        });
    }

    async function findLaserByName(name) {
        const laserName = normalizeText(name);
        if (isEmptyLaserName(laserName)) return null;

        return db.prisma.laser.findUnique({
            where: { name: laserName },
            select: { id: true },
        });
    }

    async function upsertHeader(header, { isArchived = false, clientIp, department: departmentOption } = {}) {
        const departmentSlug = normalizeDepartmentSlug(header?.department || header?.dept || departmentOption);
        const department = await getDepartment(departmentSlug);
        const legacyId = normalizeText(header?.id) || `order_${Date.now()}`;
        const legacyTab = isArchived ? 'archive_orders' : 'orders_list';
        const createdAt = parseDate(header?.createdAt);
        const contractor = await findContractorByName(getLegacyCompany(header));

        const data = stripUndefined({
            legacyTab,
            legacyId,
            type: 'standard',
            departmentId: department.id,
            contractorId: contractor?.id,
            name: getLegacyOrderName(header),
            company: contractor?.name || getLegacyCompany(header),
            isArchived,
            dateFrom: parseDate(header?.dateFrom),
            dateTo: parseDate(header?.dateTo),
            notes: normalizeText(header?.uwagi || header?.Uwagi),
            createdBy: normalizeText(header?.createdBy || header?.createdByNick || clientIp),
            ...(createdAt ? { createdAt } : {}),
        });
        const statusId = await workflowStatusesService.resolveStatusId(
            db.prisma,
            STATUS_SCOPE.DEPARTMENT_ORDER,
            DEPARTMENT_ORDER_STATUS.ACTIVE,
        );

        return db.prisma.order.upsert({
            where: {
                legacyTab_legacyId_type: {
                    legacyTab,
                    legacyId,
                    type: 'standard',
                },
            },
            create: { ...data, statusId },
            update: {
                name: data.name,
                contractorId: data.contractorId || null,
                company: data.company,
                isArchived: data.isArchived,
                dateFrom: data.dateFrom,
                dateTo: data.dateTo,
                notes: data.notes,
                createdBy: data.createdBy,
            },
            select: { id: true, legacyId: true, departmentId: true },
        });
    }

    async function saveHeaders(headers, { isArchived = false, clientIp, department } = {}) {
        if (!Array.isArray(headers)) return;

        const departmentSlug = normalizeDepartmentSlug(department || headers.find((header) => header?.department)?.department);
        const departmentRecord = await getDepartment(departmentSlug);
        const incomingIds = [];
        for (const header of headers) {
            const order = await upsertHeader(header, { isArchived, clientIp, department: departmentSlug });
            incomingIds.push(order.legacyId);
        }

        await db.prisma.order.deleteMany({
            where: {
                type: 'standard',
                isArchived,
                departmentId: departmentRecord.id,
                legacyId: { notIn: incomingIds },
                legacyTab: isArchived ? 'archive_orders' : 'orders_list',
                ...(!isArchived ? visibleDepartmentOrderWhere() : {}),
            },
        });
    }

    async function recreateOrderItems(order, items, palletsData, { modifiedById } = {}) {
        await db.prisma.orderItem.deleteMany({ where: { orderId: order.id } });
        const createdWarehouseItems = [];

        const palletRecords = new Map();
        (Array.isArray(items) ? items : []).forEach((item) => {
            const palletName = getLegacyPalletName(item);
            if (palletName && !palletRecords.has(palletName)) {
                palletRecords.set(palletName, { name: palletName });
            }
        });
        if (Array.isArray(palletsData)) {
            palletsData.forEach((pallet, index) => {
                const palletName = getPalletName(pallet);
                if (palletName) {
                    palletRecords.set(palletName, getPalletData(pallet, { name: palletName, sortOrder: index }));
                }
            });
        } else if (palletsData && typeof palletsData === 'object') {
            Object.entries(palletsData).forEach(([key, pallet], index) => {
                const palletName = getPalletName(pallet, key);
                if (palletName) {
                    palletRecords.set(palletName, getPalletData(pallet, { name: palletName, sortOrder: index }));
                }
            });
        }

        const palletByName = new Map();
        for (const [index, [name, palletData]] of [...palletRecords.entries()].entries()) {
            const status = palletData.statusCode || (palletData.ready ? PALLET_STATUS.WAITING_FOR_DRIVER_PICKUP : PALLET_STATUS.IN_PROGRESS);
            delete palletData.statusCode;
            palletData.statusId = await resolvePalletStatusId(db.prisma, status);
            palletData.ready = isPalletStatusLocked(status);
            palletData.readyForTransportAt = palletData.ready
                ? (palletData.readyForTransportAt || new Date())
                : null;
            palletData.pickedUpAt = status === PALLET_STATUS.PICKED_UP_BY_DRIVER
                ? (palletData.pickedUpAt || new Date())
                : null;
            palletData.deliveredAt = status === PALLET_STATUS.DELIVERED_BY_DRIVER
                ? (palletData.deliveredAt || new Date())
                : null;
            palletData.finishedAt = palletData.ready
                ? (palletData.finishedAt || new Date())
                : null;
            const pallet = await findOrCreatePalletForOrder(
                order,
                {
                    sortOrder: index,
                    ...palletData,
                    name,
                },
                { assignedById: modifiedById },
            );
            if (pallet) palletByName.set(pallet.name, pallet.id);
        }

        const existingItems = Array.isArray(order.items) ? order.items : [];
        const usedExistingItemIds = new Set();

        function findExistingItemForIncoming(incomingItem, index) {
            const incomingId = normalizeText(incomingItem?.id);
            if (incomingId) {
                const byId = existingItems.find(
                    (existingItem) =>
                        String(existingItem.id) === incomingId &&
                        !usedExistingItemIds.has(existingItem.id),
                );
                if (byId) return byId;
            }

            const bySortOrder = existingItems.find(
                (existingItem) =>
                    existingItem.sortOrder === index &&
                    !usedExistingItemIds.has(existingItem.id),
            );
            if (bySortOrder) return bySortOrder;

            const skuCode = getLegacySku(incomingItem);
            if (!skuCode) return null;
            return existingItems.find(
                (existingItem) =>
                    existingItem.product?.skuCode === skuCode &&
                    !usedExistingItemIds.has(existingItem.id),
            ) || null;
        }

        for (const [index, item] of (Array.isArray(items) ? items : []).entries()) {
            const product = await getOrCreateProduct(order.departmentId, item);
            if (!product) continue;
            const laser = await findLaserByName(getLegacyLaser(item));
            const existingItem = findExistingItemForIncoming(item, index);
            if (existingItem?.id) usedExistingItemIds.add(existingItem.id);

            const status = toOrderItemStatusCode(getLegacyStatus(item)) || getStatusCode(existingItem);
            const isFinishedStatus = [ORDER_ITEM_STATUS.DONE, ORDER_ITEM_STATUS.PACKED].includes(status);
            const finishedById =
                isFinishedStatus
                    ? await resolveFinishedById(item, modifiedById)
                    : null;
            const statusId = status
                ? await workflowStatusesService.resolveStatusId(
                    db.prisma,
                    STATUS_SCOPE.DEPARTMENT_ITEM,
                    status,
                    { departmentSlug: order.department?.slug || DEFAULT_DEPARTMENT },
                )
                : null;
            const laserStatusId = await workflowStatusesService.resolveStatusId(
                db.prisma,
                STATUS_SCOPE.LASER,
                getLegacyLaserStatus(item),
            );
            const sourceWarehouseOrderItemResult = existingItem?.sourceWarehouseOrderItemId
                ? null
                : await findOrCreateSourceWarehouseItemForDepartmentItem(order, product, item, index);
            const sourceWarehouseOrderItem = sourceWarehouseOrderItemResult?.item || null;

            const createdOrderItem = await db.prisma.orderItem.create({
                data: {
                    orderId: order.id,
                    productId: product.id,
                    palletId: palletByName.get(getLegacyPalletName(item)) || undefined,
                    quantity: parseQuantity(item),
                    statusId,
                    finishedAt: isFinishedStatus
                        ? getLegacyFinishedAt(item) || existingItem?.finishedAt || null
                        : null,
                    finishedById: isFinishedStatus
                        ? finishedById || existingItem?.finishedById || null
                        : null,
                    sourceWarehouseOrderItemId: existingItem?.sourceWarehouseOrderItemId || sourceWarehouseOrderItem?.id || undefined,
                    laserId: laser?.id,
                    laserStatusId,
                    sortOrder: index,
                },
                include: {
                    product: { include: { assignedTo: { select: { username: true } } } },
                    pallet: true,
                    laser: true,
                    workflowStatus: true,
                    laserWorkflowStatus: true,
                    finishedBy: { select: { username: true } },
                },
            });

            if (sourceWarehouseOrderItemResult && sourceWarehouseOrderItem?.id) {
                createdWarehouseItems.push({
                    department: order.department?.slug || DEFAULT_DEPARTMENT,
                    tab: order.legacyId || String(order.id),
                    orderId: createdOrderItem.id,
                    warehouseOrderId: order.sourceWarehouseOrderId,
                    warehouseOrderNumber: order.sourceWarehouseOrder?.orderNumber || '',
                    warehouseOrderItemId: sourceWarehouseOrderItem.id,
                    createdWarehouseItem: Boolean(sourceWarehouseOrderItemResult.created),
                    item: toLegacyItem(createdOrderItem),
                });
            }
        }
        return { createdWarehouseItems };
    }

    async function saveOrderItems(legacyId, items, { clientIp, pallets, modifiedById } = {}) {
        let order = await findOrderByLegacyId(legacyId, { isArchived: false });
        if (!order) {
            order = await upsertHeader({ id: legacyId, name: legacyId, createdBy: clientIp }, { clientIp });
        }
        return recreateOrderItems(order, items, pallets, { modifiedById });
    }

    async function savePallets(legacyId, pallets, { clientIp } = {}) {
        let order = await findOrderByLegacyId(legacyId, { isArchived: false });
        if (!order) {
            order = await upsertHeader({ id: legacyId, name: legacyId, createdBy: clientIp }, { clientIp });
        }

        order.visiblePallets = await loadVisiblePallets(order);
        const previousPallets = toLegacyPallets(order);
        const palletList = Array.isArray(pallets)
            ? pallets
            : Object.entries(pallets || {}).map(([key, pallet]) => ({ id: key, ...pallet }));

        const incomingNames = [];
        for (const [index, pallet] of palletList.entries()) {
            const name = getPalletName(pallet);
            if (!name) continue;
            incomingNames.push(name);

            const palletData = getPalletData(pallet, { name, sortOrder: index });
            const status = getLegacyPalletStatus(pallet);
            delete palletData.statusCode;
            palletData.statusId = await resolvePalletStatusId(db.prisma, status);
            palletData.ready = isPalletStatusLocked(status);
            palletData.finishedAt = palletData.ready
                ? (palletData.finishedAt || new Date())
                : null;
            const resolvedOwnerUserId = await resolvePalletOwnerUserId(pallet);
            if (resolvedOwnerUserId !== undefined) {
                palletData.ownerUserId = resolvedOwnerUserId;
            }
            await findOrCreatePalletForOrder(order, palletData);
        }

        const incomingNameSet = new Set(incomingNames);
        const visiblePallets = await loadVisiblePallets(order);
        for (const pallet of visiblePallets) {
            if (incomingNameSet.has(pallet.name)) continue;
            if (isPalletLocked(pallet)) {
                const error = new Error(`Pallet ${pallet.name} is locked by status`);
                error.status = 409;
                error.code = 'PALLET_LOCKED';
                throw error;
            }
            if (isOwnDepartmentPallet(order, pallet)) {
                await db.prisma.pallet.delete({ where: { id: pallet.id } });
            } else {
                await db.prisma.palletOrderAssignment.deleteMany({
                    where: { palletId: pallet.id, orderId: order.id },
                });
            }
        }

        const updatedOrder = await db.prisma.order.findUnique({
            where: { id: order.id },
            include: orderInclude(),
        });
        if (updatedOrder) updatedOrder.visiblePallets = await loadVisiblePallets(updatedOrder);

        return {
            order: updatedOrder ? toLegacyHeader(updatedOrder) : toLegacyHeader(order),
            previousPallets,
            nextPallets: updatedOrder ? toLegacyPallets(updatedOrder) : [],
        };
    }

    async function patchOrderItem({ legacyId, itemId, field, value, timestamp, modifiedById }) {
        const order = await findOrderByLegacyId(legacyId, { isArchived: false });
        if (!order) return null;

        const itemIndex = getLegacyItemIndex(itemId);
        let item = order.items.find((currentItem) => String(currentItem.id) === String(itemId));
        if (!item && itemIndex !== null) {
            item = order.items.find((currentItem) => currentItem.sortOrder === itemIndex);
        }
        if (!item && itemIndex !== null && itemIndex > 0) {
            item = order.items.find((currentItem) => currentItem.sortOrder === itemIndex - 1);
        }
        if (!item && itemIndex !== null) {
            item = order.items[itemIndex] || order.items[itemIndex - 1];
        }
        if (!item) return null;

        const serverTimestamp = item.updatedAt?.getTime?.();
        const clientTimestamp = timestamp ? Number(timestamp) : null;
        if (
            clientTimestamp &&
            Number.isFinite(clientTimestamp) &&
            serverTimestamp &&
            serverTimestamp > clientTimestamp
        ) {
            return {
                conflict: true,
                serverValue: getLegacyFieldValue(item, field),
                serverTimestamp,
            };
        }

        const nextItemTimestamp = new Date();
        const data = {};
        let nextSourceWarehouseItemStatus = null;
        let sourceWarehouseItemReopened = false;
        let progressChanged = false;
        let laserCutMarked = false;
        if (field === 'Status') {
            const status = toOrderItemStatusCode(value);
            const departmentSlug = order.department?.slug || DEFAULT_DEPARTMENT;
            const previousStatus = getStatusCode(item);
            const statusChanged = Boolean(status) && status !== previousStatus;
            const wasCompleted = isDepartmentItemCompleted(item, departmentSlug);
            const workflowStatus = status
                ? await workflowStatusesService.resolveStatus(
                    db.prisma,
                    STATUS_SCOPE.DEPARTMENT_ITEM,
                    status,
                    { departmentSlug: order.department?.slug || DEFAULT_DEPARTMENT },
                )
                : null;
            data.statusId = workflowStatus?.id || null;
            if (status === ORDER_ITEM_STATUS.CUT) data.cutAt = new Date();
            if (item.laserId && !item.cutAt && statusChanged) {
                data.cutAt = data.cutAt || new Date();
                data.laserStatusId = await workflowStatusesService.resolveStatusId(
                    db.prisma,
                    STATUS_SCOPE.LASER,
                    LASER_CUT_STATUS_CODE,
                );
                laserCutMarked = true;
            }
            if (workflowStatus?.isTerminal) {
                data.finishedAt = new Date();
                Object.assign(data, getFinishedByData(modifiedById));
            } else if (item.finishedAt) {
                data.finishedAt = null;
                data.finishedById = null;
            }
            const isCompleted = Boolean(workflowStatus?.isTerminal || status === getReadyItemStatusForDepartment(departmentSlug));
            nextSourceWarehouseItemStatus = isCompleted
                ? WAREHOUSE_ORDER_ITEM_STATUS.PRODUCTION_READY
                : WAREHOUSE_ORDER_ITEM_STATUS.IN_PRODUCTION;
            progressChanged = wasCompleted !== isCompleted;
        }
        else if (field === 'Laser') {
            const laser = await findLaserByName(value);
            data.laserId = laser?.id || null;
            if (laser?.id && !item.laserWorkflowStatus) {
                data.laserStatusId = await workflowStatusesService.resolveStatusId(
                    db.prisma,
                    STATUS_SCOPE.LASER,
                    'LASER_WAITING',
                );
            }
        }
        else if (field === 'assignedTo' || field === 'Do kogo' || field === 'Osoba') {
            const product = await db.prisma.product.update({
                where: { id: item.productId },
                data: await getProductAssigneeData(db.prisma, normalizeText(value)),
                include: { assignedTo: { select: { username: true } } },
            });
            const updated = await db.prisma.orderItem.update({
                where: { id: item.id },
                data: { updatedAt: nextItemTimestamp },
                include: {
                    product: { include: { assignedTo: { select: { username: true } } } },
                    pallet: true,
                    laser: true,
                    workflowStatus: true,
                    laserWorkflowStatus: true,
                    finishedBy: { select: { username: true } },
                },
            });
            return {
                item: toLegacyItem({ ...updated, product }),
                serverTimestamp: nextItemTimestamp.getTime(),
            };
        }
        else if (field === 'Wymiar' || field === 'szt.') {
            const product = await db.prisma.product.update({
                where: { id: item.productId },
                data: { dimension: normalizeText(value) || '' },
                include: { assignedTo: { select: { username: true } } },
            });
            const updated = await db.prisma.orderItem.update({
                where: { id: item.id },
                data: { updatedAt: nextItemTimestamp },
                include: {
                    product: { include: { assignedTo: { select: { username: true } } } },
                    pallet: true,
                    laser: true,
                    workflowStatus: true,
                    laserWorkflowStatus: true,
                    finishedBy: { select: { username: true } },
                },
            });
            return {
                item: toLegacyItem({ ...updated, product }),
                serverTimestamp: nextItemTimestamp.getTime(),
            };
        }
        else if (field === 'Ilo\u015b\u0107' || field === 'Ilosc' || field === 'Sztuki') {
            data.quantity = parseQuantity({ quantity: value });
        } else if (field === 'Paleta') {
            const palletName = normalizeText(value);
            if (item.pallet && isPalletLocked(item.pallet) && item.pallet.name !== palletName) {
                const error = new Error(`Pallet ${item.pallet.name} is locked by status`);
                error.status = 409;
                error.code = 'PALLET_LOCKED';
                throw error;
            }
            if (palletName) {
                const existingTargetPallet = await findVisiblePalletByName(order, palletName);
                if (
                    existingTargetPallet &&
                    isPalletLocked(existingTargetPallet) &&
                    Number(item.palletId) !== Number(existingTargetPallet.id)
                ) {
                    const error = new Error(`Pallet ${existingTargetPallet.name} is locked by status`);
                    error.status = 409;
                    error.code = 'PALLET_LOCKED';
                    throw error;
                }
                const defaultPalletStatusId = await resolvePalletStatusId(db.prisma, PALLET_STATUS.IN_PROGRESS);
                const pallet = await findOrCreatePalletForOrder(
                    order,
                    { name: palletName, statusId: defaultPalletStatusId, ready: false, finishedAt: null },
                    { assignedById: modifiedById },
                );
                data.palletId = pallet.id;
            } else {
                data.palletId = null;
            }
        } else {
            return {
                item: toLegacyItem(item),
                serverTimestamp,
            };
        }

        const updated = await db.prisma.orderItem.update({
            where: { id: item.id },
            data: { ...data, updatedAt: nextItemTimestamp },
            include: {
                product: { include: { assignedTo: { select: { username: true } } } },
                pallet: true,
                laser: true,
                workflowStatus: true,
                laserWorkflowStatus: true,
                finishedBy: { select: { username: true } },
            },
        });
        if (nextSourceWarehouseItemStatus && updated.sourceWarehouseOrderItemId) {
            const warehouseStatusId = await workflowStatusesService.resolveStatusId(
                db.prisma,
                STATUS_SCOPE.WAREHOUSE_ITEM,
                nextSourceWarehouseItemStatus,
            );
            if (nextSourceWarehouseItemStatus === WAREHOUSE_ORDER_ITEM_STATUS.PRODUCTION_READY) {
                await db.prisma.warehouseOrderItem.update({
                    where: { id: updated.sourceWarehouseOrderItemId },
                    data: { statusId: warehouseStatusId },
                });
            } else {
                const result = await db.prisma.warehouseOrderItem.updateMany({
                    where: {
                        id: updated.sourceWarehouseOrderItemId,
                        workflowStatus: { code: WAREHOUSE_ORDER_ITEM_STATUS.PRODUCTION_READY },
                    },
                    data: { statusId: warehouseStatusId },
                });
                sourceWarehouseItemReopened = progressChanged || Number(result?.count || 0) > 0;
            }
        }
        return {
            item: toLegacyItem(updated),
            serverTimestamp: nextItemTimestamp.getTime(),
            department: order.department?.slug || 'progi',
            progressChanged,
            laserCutMarked,
            sourceWarehouseOrderId: order.sourceWarehouseOrderId || null,
            sourceWarehouseOrderNumber: order.sourceWarehouseOrder?.orderNumber || '',
            sourceWarehouseOrderItemId: updated.sourceWarehouseOrderItemId || null,
            sourceWarehouseItemReady:
                nextSourceWarehouseItemStatus === WAREHOUSE_ORDER_ITEM_STATUS.PRODUCTION_READY
                && Boolean(updated.sourceWarehouseOrderItemId),
            sourceWarehouseItemReopened:
                sourceWarehouseItemReopened
                && nextSourceWarehouseItemStatus === WAREHOUSE_ORDER_ITEM_STATUS.IN_PRODUCTION
                && Boolean(updated.sourceWarehouseOrderItemId),
        };
    }

    async function deleteOrderItems(legacyId) {
        const order = await findOrderByLegacyId(legacyId, { isArchived: false });
        if (!order) return;
        const sourceWarehouseOrderItemIds = order.items
            .map((item) => item.sourceWarehouseOrderItemId)
            .filter((id) => Number.isInteger(id));
        if (sourceWarehouseOrderItemIds.length > 0) {
            const errorStatusId = await workflowStatusesService.resolveStatusId(
                db.prisma,
                STATUS_SCOPE.WAREHOUSE_ITEM,
                WAREHOUSE_ORDER_ITEM_STATUS.ERROR,
            );
            const errorReason = 'Pozycja usunięta z zamówienia działowego.';
            const errorItems = await db.prisma.warehouseOrderItem.findMany({
                where: { id: { in: sourceWarehouseOrderItemIds } },
                include: warehouseErrorItemInclude(),
            });
            await db.prisma.warehouseOrderItem.updateMany({
                where: { id: { in: sourceWarehouseOrderItemIds } },
                data: {
                    palletId: null,
                    statusId: errorStatusId,
                    errorReason,
                },
            });
            notifyWarehouseItemErrors(errorItems, errorReason);
        }
        await db.prisma.orderItem.deleteMany({ where: { orderId: order.id } });
        const visiblePallets = await loadVisiblePallets(order);
        const ownPalletIds = visiblePallets
            .filter((pallet) => isOwnDepartmentPallet(order, pallet))
            .map((pallet) => pallet.id);
        if (ownPalletIds.length > 0) {
            await db.prisma.pallet.deleteMany({ where: { id: { in: ownPalletIds } } });
        }
    }

    async function deleteOrderItem({ legacyId, itemId }) {
        const order = await findOrderByLegacyId(legacyId, { isArchived: false });
        if (!order) return null;

        const itemIndex = getLegacyItemIndex(itemId);
        let item = order.items.find((currentItem) => String(currentItem.id) === String(itemId));
        if (!item && itemIndex !== null) {
            item = order.items.find((currentItem) => currentItem.sortOrder === itemIndex);
        }
        if (!item && itemIndex !== null && itemIndex > 0) {
            item = order.items.find((currentItem) => currentItem.sortOrder === itemIndex - 1);
        }
        if (!item && itemIndex !== null) {
            item = order.items[itemIndex] || order.items[itemIndex - 1];
        }
        if (!item) return null;

        const deletedItem = toLegacyItem(item);
        if (item.sourceWarehouseOrderItemId) {
            const errorStatusId = await workflowStatusesService.resolveStatusId(
                db.prisma,
                STATUS_SCOPE.WAREHOUSE_ITEM,
                WAREHOUSE_ORDER_ITEM_STATUS.ERROR,
            );
            const errorReason = 'Pozycja usunięta z zamówienia działowego.';
            const errorItem = await db.prisma.warehouseOrderItem.findUnique({
                where: { id: item.sourceWarehouseOrderItemId },
                include: warehouseErrorItemInclude(),
            });
            await db.prisma.warehouseOrderItem.update({
                where: { id: item.sourceWarehouseOrderItemId },
                data: {
                    palletId: null,
                    statusId: errorStatusId,
                    errorReason,
                },
            });
            notifyWarehouseItemErrors(errorItem ? [errorItem] : [], errorReason);
        }
        await db.prisma.orderItem.delete({ where: { id: item.id } });
        return {
            item: deletedItem,
            orderId: String(item.id),
            serverTimestamp: Date.now(),
            department: order.department?.slug || DEFAULT_DEPARTMENT,
        };
    }

    async function deletePallets(legacyId) {
        const order = await findOrderByLegacyId(legacyId, { isArchived: false });
        if (!order) return;
        const visiblePallets = await loadVisiblePallets(order);
        const ownPalletIds = visiblePallets
            .filter((pallet) => isOwnDepartmentPallet(order, pallet))
            .map((pallet) => pallet.id);
        if (ownPalletIds.length > 0) {
            await db.prisma.pallet.deleteMany({ where: { id: { in: ownPalletIds } } });
        }
        await db.prisma.palletOrderAssignment.deleteMany({ where: { orderId: order.id } });
    }

    async function deleteOrderFromSystem({ legacyId, department }) {
        const order = await findOrderByLegacyId(legacyId, { department });
        if (!order) return null;

        const detachedWarehouseOrderId = order.sourceWarehouseOrderId || null;
        const updatedOrder = await db.prisma.order.update({
            where: { id: order.id },
            data: {
                legacyTab: 'archive_orders',
                isArchived: true,
                sourceWarehouseOrderId: null,
            },
            include: orderInclude(),
        });

        return {
            ...toLegacyHeader(updatedOrder),
            detachedWarehouseOrderId,
        };
    }

    async function moveHeaderToArchive(archiveOrder, options = {}) {
        const legacyId = normalizeText(archiveOrder?.id);
        if (!legacyId) return null;
        const department = normalizeDepartmentSlug(archiveOrder?.department || archiveOrder?.dept || options.department);

        const order = await findOrderByLegacyId(legacyId, { isArchived: false, department });
        const archivedOrder = await findOrderByLegacyId(legacyId, { isArchived: true, department });
        if (!order) {
            return upsertHeader(
                archiveOrder,
                { isArchived: true, department },
            );
        }

        if (archivedOrder) {
            await db.prisma.order.delete({ where: { id: order.id } });
            return db.prisma.order.update({
                where: { id: archivedOrder.id },
                data: {
                    dateFrom: parseDate(archiveOrder.dateFrom) || archivedOrder.dateFrom,
                    dateTo: parseDate(archiveOrder.dateTo) || archivedOrder.dateTo,
                },
                select: { id: true, legacyId: true },
            });
        }

        return db.prisma.order.update({
            where: { id: order.id },
            data: {
                legacyTab: 'archive_orders',
                isArchived: true,
                dateFrom: parseDate(archiveOrder.dateFrom) || order.dateFrom,
                dateTo: parseDate(archiveOrder.dateTo) || order.dateTo,
            },
            select: { id: true, legacyId: true },
        });
    }

    async function moveOrderDepartment({ orderId, fromDepartment, toDepartment }) {
        const targetDepartment = await getDepartment(toDepartment);
        const order = await findOrderByLegacyId(orderId, { isArchived: false, department: fromDepartment });
        if (!order) return null;

        if (order.departmentId === targetDepartment.id) {
            return toLegacyHeader(order);
        }

        await db.prisma.order.update({
            where: { id: order.id },
            data: { departmentId: targetDepartment.id },
        });

        for (const item of order.items) {
            const nextProduct = await getOrCreateProduct(targetDepartment.id, toLegacyItem(item));
            if (!nextProduct) continue;

            await db.prisma.orderItem.update({
                where: { id: item.id },
                data: { productId: nextProduct.id },
            });
        }

        const movedOrder = await findOrderByLegacyId(orderId, {
            isArchived: false,
            department: targetDepartment.slug,
        });
        return movedOrder ? toLegacyHeader(movedOrder) : null;
    }

    async function markReadyForWarehouse({ legacyId, department } = {}) {
        const order = await findOrderByLegacyId(legacyId, { isArchived: false, department });
        if (!order) return null;

        const departmentSlug = order.department?.slug || DEFAULT_DEPARTMENT;
        const requiredStatus = getReadyItemStatusForDepartment(departmentSlug);
        const notReadyItems = order.items.filter((item) => getStatusCode(item) !== requiredStatus || !item.finishedAt);
        const unassignedPalletItems = order.items.filter((item) => !item.palletId);
        const visiblePallets = await loadVisiblePallets(order);
        const notReadyPallets = visiblePallets.filter((pallet) =>
            isOwnDepartmentPallet(order, pallet) && !isPalletReadyForWarehouse(pallet),
        );

        if (notReadyItems.length > 0 || notReadyPallets.length > 0 || unassignedPalletItems.length > 0) {
            const error = new Error('Order contains items or pallets that are not ready for warehouse');
            error.status = 409;
            error.code = 'NOT_READY';
            error.details = notReadyItems.map((item) => ({
                id: item.id,
                sku: item.product?.skuCode,
                model: item.product?.model,
                status: getStatusCode(item),
            }));
            error.unassignedItems = unassignedPalletItems.map((item) => ({
                id: item.id,
                sku: item.product?.skuCode,
                model: item.product?.model,
                status: getStatusCode(item),
            }));
            error.pallets = notReadyPallets.map((pallet) => ({
                id: pallet.id,
                name: pallet.name,
                type: pallet.type,
                status: getStatusCode(pallet),
                ready: isPalletReadyForWarehouse(pallet),
            }));
            throw error;
        }

        const readyOrderStatusId = await workflowStatusesService.resolveStatusId(
            db.prisma,
            STATUS_SCOPE.DEPARTMENT_ORDER,
            DEPARTMENT_ORDER_STATUS.SENT_TO_WAREHOUSE,
        );
        const warehouseReadyStatusId = await workflowStatusesService.resolveStatusId(
            db.prisma,
            STATUS_SCOPE.WAREHOUSE_ITEM,
            WAREHOUSE_ORDER_ITEM_STATUS.PRODUCTION_READY,
        );

        const updatedOrder = await db.prisma.$transaction(async (tx) => {
            await tx.order.update({
                where: { id: order.id },
                data: { statusId: readyOrderStatusId },
            });

            const sourceItemIds = order.items
                .map((item) => item.sourceWarehouseOrderItemId)
                .filter((id) => Number.isInteger(id));

            if (sourceItemIds.length > 0) {
                await tx.warehouseOrderItem.updateMany({
                    where: { id: { in: sourceItemIds } },
                    data: { statusId: warehouseReadyStatusId },
                });
            }

            return tx.order.findUnique({
                where: { id: order.id },
                include: orderInclude(),
            });
        });

        return updatedOrder ? toLegacyHeader(updatedOrder) : null;
    }

    return {
        deleteOrderFromSystem,
        deleteOrderItem,
        deleteOrderItems,
        deletePallets,
        getOrderItems,
        getPallets,
        listHeaders,
        markReadyForWarehouse,
        moveHeaderToArchive,
        moveOrderDepartment,
        patchOrderItem,
        saveHeaders,
        saveOrderItems,
        savePallets,
    };
}

module.exports = createRelationalOrdersService;
