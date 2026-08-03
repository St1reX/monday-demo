const {
    ORDER_ITEM_STATUS,
    WAREHOUSE_ORDER_STATUS,
} = require('../../../shared/constants/statuses.constants');
const {
    getStatusCode,
} = require('../../statuses/workflow-statuses.service');

const DEFAULT_DEPARTMENT = 'progi';
const STATS_RESET_SETTING_KEY = 'admin_statistics_reset_at';
const STATS_FIELDS = {
    braki_stats: 'totalFromShortages',
    company_stats: 'totalFromWholesale',
};

function resolveStatsField(table) {
    const fieldName = STATS_FIELDS[table];
    if (!fieldName) {
        const error = new Error('Invalid stats table');
        error.status = 400;
        throw error;
    }
    return fieldName;
}

function serviceError(status, message, cause) {
    const error = new Error(message);
    error.status = status;
    error.cause = cause;
    return error;
}

function normalizeText(value) {
    if (value === null || value === undefined) return null;
    const normalized = String(value).trim();
    return normalized.length ? normalized : null;
}

function normalizeSku(value) {
    return normalizeText(value)?.toUpperCase() || null;
}

function parseQuantity(value) {
    const quantity = Number.parseInt(String(value ?? 0).replace(',', '.'), 10);
    return Number.isFinite(quantity) ? quantity : 0;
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

function toStatsOrder(order) {
    const totalOrders = order.items.reduce((sum, item) => sum + (item.quantity || 0), 0);
    const totalCompleted = order.items.reduce(
        (sum, item) => (getStatusCode(item) === ORDER_ITEM_STATUS.DONE ? sum + (item.quantity || 0) : sum),
        0,
    );

    return {
        id: order.id,
        name: order.name,
        Nazwa: order.name,
        company: order.contractor?.name || order.company,
        archivedAt: order.isArchived ? toLegacyDate(order.updatedAt) : undefined,
        archivedAtTimestamp: order.isArchived ? order.updatedAt?.getTime?.() : undefined,
        createdAt: toLegacyDate(order.createdAt),
        lastModified: order.updatedAt?.toISOString?.(),
        department: order.department?.slug || DEFAULT_DEPARTMENT,
        dateFrom: toLegacyDate(order.dateFrom),
        dateTo: toLegacyDate(order.dateTo),
        totalOrders,
        totalCompleted,
        progressValue: totalOrders > 0 ? Math.round((totalCompleted / totalOrders) * 100) : 0,
    };
}

function toStatsItem(item) {
    return {
        SKU: item.product.skuCode,
        Kod: item.product.skuCode,
        Model: item.product.model,
        model: item.product.model,
        Nazwa: item.product.model,
        'Ilo\u015b\u0107': item.quantity || 0,
        quantity: item.quantity || 0,
        finishedAt: item.finishedAt?.toISOString?.() || '',
        'Data Gotowe': toLegacyDate(item.finishedAt) || '',
    };
}

function parseDateRange(query = {}) {
    const from = query.dateFrom ? new Date(`${query.dateFrom}T00:00:00.000`) : null;
    const to = query.dateTo ? new Date(`${query.dateTo}T23:59:59.999`) : null;

    return {
        from: from && !Number.isNaN(from.getTime()) ? from : null,
        to: to && !Number.isNaN(to.getTime()) ? to : null,
    };
}

function isDateInRange(date, range) {
    if (!date || Number.isNaN(date.getTime())) return false;
    if (range.from && date < range.from) return false;
    if (range.to && date > range.to) return false;
    return true;
}

function parseValidDate(value) {
    if (!value) return null;
    const date = value instanceof Date ? value : new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
}

function latestValidDate(values) {
    return values
        .map(parseValidDate)
        .filter(Boolean)
        .sort((first, second) => second - first)[0] || null;
}

function startOfIsoWeek(date) {
    const result = new Date(date);
    result.setHours(0, 0, 0, 0);
    const day = result.getDay() || 7;
    result.setDate(result.getDate() - day + 1);
    return result;
}

function dateKey(date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

function formatDisplayDate(date) {
    const day = String(date.getDate()).padStart(2, '0');
    const month = String(date.getMonth() + 1).padStart(2, '0');
    return `${day}.${month}.${date.getFullYear()}`;
}

function parseDateKey(key) {
    const [year, month, day] = String(key || '').split('-').map(Number);
    if (!year || !month || !day) return null;
    const date = new Date(year, month - 1, day);
    return Number.isNaN(date.getTime()) ? null : date;
}

function weekKey(date) {
    return dateKey(startOfIsoWeek(date));
}

function weekLabelFromKey(key) {
    const start = parseDateKey(key);
    if (!start) return key;
    const end = new Date(start);
    end.setDate(end.getDate() + 6);
    return `${formatDisplayDate(start)} do ${formatDisplayDate(end)}`;
}

async function readJsonArrayFromTable(prisma, table) {
    const fieldName = resolveStatsField(table);
    const rows = await prisma.productStats.findMany({
        where: { [fieldName]: { gt: 0 } },
        include: {
            product: {
                select: {
                    skuCode: true,
                    model: true,
                },
            },
        },
        orderBy: [{ [fieldName]: 'desc' }, { id: 'asc' }],
    });
    return rows.map((row) => ({
        sku: row.product.skuCode,
        bom: row.product.skuCode,
        name: row.product.model,
        total: row[fieldName],
    }));
}

async function saveStatsArrayToTable(prisma, table, stats) {
    const fieldName = resolveStatsField(table);

    await prisma.$transaction(async (tx) => {
        await tx.productStats.updateMany({
            data: { [fieldName]: 0 },
        });

        for (const stat of Array.isArray(stats) ? stats : []) {
            const quantity = parseQuantity(stat?.total);
            if (quantity <= 0) continue;
            const product = await getOrCreateStatsProduct(tx, {
                sku: stat?.sku || stat?.bom,
                name: stat?.name,
            });
            await tx.productStats.upsert({
                where: { productId: product.id },
                create: {
                    productId: product.id,
                    [fieldName]: quantity,
                },
                update: { [fieldName]: quantity },
            });
        }
    });
}

async function incrementStatsTable(prisma, table, { sku, name, quantity }) {
    const fieldName = resolveStatsField(table);
    const numericQuantity = parseQuantity(quantity);
    if (numericQuantity <= 0) return;

    await prisma.$transaction(async (tx) => {
        const product = await getOrCreateStatsProduct(tx, { sku, name });
        await tx.productStats.upsert({
            where: { productId: product.id },
            create: {
                productId: product.id,
                [fieldName]: numericQuantity,
            },
            update: {
                [fieldName]: { increment: numericQuantity },
            },
        });
    });
}

async function getOrCreateStatsProduct(prisma, { sku, name }) {
    const skuCode = normalizeSku(sku);
    const productName = normalizeText(name);
    if (!skuCode) {
        const error = new Error('Missing product SKU');
        error.status = 400;
        throw error;
    }

    const department = await prisma.department.findUnique({
        where: { slug: DEFAULT_DEPARTMENT },
        select: { id: true },
    });
    if (!department) {
        const error = new Error(`Department not found: ${DEFAULT_DEPARTMENT}`);
        error.status = 500;
        throw error;
    }

    return prisma.product.upsert({
        where: { skuCode },
        create: {
            departmentId: department.id,
            skuCode,
            model: productName || skuCode,
            sourceDetails: {
                createdBy: 'stats-service',
                source: 'stats-endpoint',
            },
        },
        update: productName ? { model: productName } : { skuCode },
        select: { id: true },
    });
}

function createStatsService({ db }) {
    const prisma = db.prisma;
    const contractorCompaniesCache = {
        expiresAt: 0,
        value: [],
    };

    async function getKnownContractorCompanies() {
        const now = Date.now();
        if (contractorCompaniesCache.expiresAt > now) {
            return contractorCompaniesCache.value;
        }

        const contractors = await prisma.orderContractor.findMany({
            where: { active: true },
            select: { name: true },
            orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
        });
        contractorCompaniesCache.value = contractors
            .map((contractor) => contractor.name)
            .filter(Boolean)
            .map((name) => ({ key: name.toLowerCase(), name }));
        contractorCompaniesCache.expiresAt = now + 5 * 60 * 1000;
        return contractorCompaniesCache.value;
    }

    async function getStatsResetAt() {
        const setting = await prisma.systemSetting.findUnique({
            where: { settingKey: STATS_RESET_SETTING_KEY },
            select: { settingValue: true },
        });
        const resetAt = setting?.settingValue ? new Date(setting.settingValue) : null;
        return resetAt && !Number.isNaN(resetAt.getTime()) ? resetAt : null;
    }

    function createStatsHandlers(table) {
        function getStats(callback) {
            readJsonArrayFromTable(prisma, table)
                .then((data) => callback(null, data))
                .catch((error) => callback(serviceError(error.status || 500, error.message || 'Database error', error)));
        }

        function saveStats(input, callback) {
            if (Array.isArray(input)) {
                saveStatsArrayToTable(prisma, table, input)
                    .then(() => callback(null, { success: true }))
                    .catch((error) => callback(serviceError(error.status || 500, error.message || 'Database error', error)));
                return;
            }

            incrementStatsTable(prisma, table, input)
                .then(() => callback(null, { success: true }))
                .catch((error) => callback(serviceError(error.status || 500, error.message || 'Database error', error)));
        }

        return { getStats, saveStats };
    }

    function getCompanyStats(input, callback) {
        readJsonArrayFromTable(prisma, 'company_stats')
            .then((data) => callback(null, data))
            .catch((error) => callback(serviceError(error.status || 500, error.message || 'Database error', error)));
    }

    function saveCompanyStats(input, callback) {
        if (Array.isArray(input.body)) {
            saveStatsArrayToTable(prisma, 'company_stats', input.body)
                .then(() => callback(null, { success: true }))
                .catch((error) => callback(serviceError(error.status || 500, error.message || 'Database error', error)));
            return;
        }

        const { sku, name, quantity } = input.body;
        incrementStatsTable(prisma, 'company_stats', { sku, name, quantity })
            .then(() => callback(null, { success: true }))
            .catch((error) => callback(serviceError(error.status || 500, error.message || 'Database error', error)));
    }

    function clearProductStats(input, callback) {
        const resetAt = new Date();
        prisma.$transaction(async (tx) => {
            const result = await tx.productStats.updateMany({
                data: {
                    totalFromShortages: 0,
                    totalFromWholesale: 0,
                },
            });
            await tx.systemSetting.upsert({
                where: { settingKey: STATS_RESET_SETTING_KEY },
                create: {
                    settingKey: STATS_RESET_SETTING_KEY,
                    settingValue: resetAt.toISOString(),
                },
                update: { settingValue: resetAt.toISOString() },
            });
            return result;
        })
            .then((result) => callback(null, { success: true, cleared: result.count || 0, resetAt: resetAt.toISOString() }))
            .catch((error) => callback(serviceError(500, 'Failed to clear statistics', error)));
    }

    async function getDepartmentId(departmentSlug) {
        if (!departmentSlug || departmentSlug === 'all') return null;
        const department = await prisma.department.findUnique({
            where: { slug: departmentSlug },
            select: { id: true },
        });
        return department?.id || -1;
    }

    async function getRelationalOrders({ department, isArchived } = {}) {
        const departmentId = await getDepartmentId(department);
        const orders = await prisma.order.findMany({
            where: {
                type: 'standard',
                isArchived,
                ...(departmentId ? { departmentId } : {}),
            },
            include: {
                department: { select: { slug: true } },
                contractor: { select: { name: true } },
                items: {
                    include: {
                        product: true,
                        workflowStatus: true,
                    },
                },
            },
            orderBy: [{ id: 'desc' }],
        });
        return orders.map(toStatsOrder);
    }

    async function getOrderItemsBatch(orderIds) {
        if (orderIds.length === 0) return {};

        const relationalRows = await prisma.order.findMany({
            where: {
                type: 'standard',
                id: { in: orderIds },
            },
            select: {
                id: true,
                items: {
                    include: {
                        product: true,
                    },
                    orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
                },
            },
        });

        const itemsByOrderId = {};
        relationalRows.forEach((row) => {
            itemsByOrderId[row.id] = row.items.map(toStatsItem);
        });
        return itemsByOrderId;
    }

    async function getWeeklyCompletedProducts({ department, dateRange, statsResetAt }) {
        const departmentId = await getDepartmentId(department);
        const currentWeekStart = startOfIsoWeek(new Date());
        const whereFinishedAt = {
            not: null,
            lt: currentWeekStart,
            ...(statsResetAt ? { gte: statsResetAt } : {}),
            ...(dateRange.from ? { gte: dateRange.from } : {}),
            ...(dateRange.to ? { lte: dateRange.to } : {}),
        };

        const [orderItems, shortages] = await Promise.all([
            prisma.orderItem.findMany({
                where: {
                    finishedAt: whereFinishedAt,
                    ...(departmentId && departmentId > 0
                        ? { order: { departmentId } }
                        : {}),
                },
                select: {
                    finishedAt: true,
                    quantity: true,
                },
            }),
            prisma.brakiShortage.findMany({
                where: {
                    finishedAt: whereFinishedAt,
                    ...(departmentId && departmentId > 0 ? { departmentId } : {}),
                },
                select: {
                    finishedAt: true,
                    quantity: true,
                },
            }),
        ]);

        const weekly = {};
        const addCompleted = (entry, source) => {
            const finishedAt = parseValidDate(entry.finishedAt);
            if (!finishedAt) return;
            const key = weekKey(finishedAt);
            if (!weekly[key]) {
                const start = parseDateKey(key);
                const end = start ? new Date(start) : null;
                if (end) end.setDate(end.getDate() + 6);
                weekly[key] = {
                    week: key,
                    weekStart: start ? dateKey(start) : key,
                    weekEnd: end ? dateKey(end) : key,
                    label: weekLabelFromKey(key),
                    totalQty: 0,
                    wholesaleQty: 0,
                    shortagesQty: 0,
                };
            }
            const quantity = Math.max(0, Number.parseInt(entry.quantity || 0, 10) || 0);
            weekly[key].totalQty += quantity;
            if (source === 'shortages') {
                weekly[key].shortagesQty += quantity;
            } else {
                weekly[key].wholesaleQty += quantity;
            }
        };

        orderItems.forEach((item) => addCompleted(item, 'wholesale'));
        shortages.forEach((shortage) => addCompleted(shortage, 'shortages'));

        return Object.keys(weekly).sort().map((key) => weekly[key]);
    }

    async function addWarehouseStatistics({
        companyOrders,
        productStats,
        monthlyOrders,
        companyDates,
        completionTimes,
        dateRange,
        department,
        knownCompanies,
        statsResetAt,
        trendData,
    }) {
        const departmentId = await getDepartmentId(department);
        const terminalStatuses = [
            WAREHOUSE_ORDER_STATUS.WAITING_FOR_TRANSPORT,
            WAREHOUSE_ORDER_STATUS.SHIPPED,
        ];
        const orders = await prisma.warehouseOrder.findMany({
            where: {
                archivedAt: null,
                workflowStatus: { code: { in: terminalStatuses } },
            },
            include: {
                workflowStatus: true,
                items: {
                    ...(departmentId && departmentId > 0
                        ? { where: { product: { departmentId } } }
                        : {}),
                    include: {
                        product: true,
                    },
                },
            },
        });
        let includedCount = 0;

        orders.forEach((order) => {
            const items = order.items || [];
            if (!items.length) return;

            const orderDate = parseValidDate(order.createdAt);
            const completionDate =
                parseValidDate(order.readyAt)
                || parseValidDate(order.archivedAt)
                || parseValidDate(order.updatedAt);
            const activityDate = completionDate || orderDate;

            if (statsResetAt && (!activityDate || activityDate < statsResetAt)) return;
            if ((dateRange.from || dateRange.to) && !isDateInRange(orderDate || activityDate, dateRange)) return;
            includedCount++;

            let company = order.company || 'Nieznana';
            const orderNumberLower = String(order.orderNumber || '').toLowerCase();
            for (const known of knownCompanies) {
                if (orderNumberLower.includes(known.key)) {
                    company = known.name;
                    break;
                }
            }

            const companyKey = company.toLowerCase().trim();
            if (!companyOrders[companyKey]) {
                companyOrders[companyKey] = {
                    name: company,
                    orders: [],
                    totalQty: 0,
                    orderCount: 0,
                };
            }
            companyOrders[companyKey].orderCount++;

            if (!companyDates[companyKey]) companyDates[companyKey] = { name: company, dates: [] };
            if (orderDate) companyDates[companyKey].dates.push(orderDate.toISOString().slice(0, 10));

            if (orderDate) {
                const monthKey = orderDate.toISOString().slice(0, 7);
                if (!monthlyOrders[monthKey]) monthlyOrders[monthKey] = { orderCount: 0, productQty: 0 };
                monthlyOrders[monthKey].orderCount++;
                if (!trendData[monthKey]) trendData[monthKey] = { newOrders: 0, completedOrders: 0 };
                trendData[monthKey].newOrders++;
            }

            if (completionDate && orderDate) {
                const diffDays = Math.max(
                    0,
                    Math.round((completionDate - orderDate) / (1000 * 60 * 60 * 24)),
                );
                if (diffDays < 365) completionTimes.push(diffDays);

                const completionMonth = completionDate.toISOString().slice(0, 7);
                if (!trendData[completionMonth]) trendData[completionMonth] = { newOrders: 0, completedOrders: 0 };
                trendData[completionMonth].completedOrders++;
            }

            items.forEach((item) => {
                const qty = Number.parseInt(item.quantity || 0, 10) || 0;
                const sku = item.product?.skuCode || 'unknown';
                const model = item.product?.model || sku;

                companyOrders[companyKey].totalQty += qty;

                if (!productStats[sku]) {
                    productStats[sku] = { sku, model, totalQty: 0, orderCount: 0, months: {} };
                }
                productStats[sku].totalQty += qty;
                productStats[sku].orderCount++;

                if (orderDate) {
                    const monthKey = orderDate.toISOString().slice(0, 7);
                    if (!productStats[sku].months[monthKey]) productStats[sku].months[monthKey] = 0;
                    productStats[sku].months[monthKey] += qty;
                    if (monthlyOrders[monthKey]) monthlyOrders[monthKey].productQty += qty;
                }
            });
        });

        return includedCount;
    }

    async function getAdminStatistics(input, callback) {
        try {
            const deptFilter = input.query.department || 'all';
            const dateRange = parseDateRange(input.query);
            const statsResetAt = await getStatsResetAt();

            const [activeOrders, archiveOrders] = await Promise.all([
                getRelationalOrders({ department: deptFilter, isArchived: false }),
                getRelationalOrders({ department: deptFilter, isArchived: true }),
            ]);

            const allOrders = [];
            const addOrders = (orders, isArchived) => {
                orders.forEach((order) => {
                    const dept = order.department || DEFAULT_DEPARTMENT;
                    if (deptFilter !== 'all' && deptFilter !== dept) return;
                    allOrders.push({ ...order, _dept: dept, _isArchived: isArchived });
                });
            };

            addOrders(activeOrders, false);
            const archiveCutoff = Date.now() - 730 * 24 * 60 * 60 * 1000;
            const recentArchiveOrders = archiveOrders.filter((order) => {
                const numericTimestamp = Number(order.archivedAtTimestamp || 0);
                const timestamp =
                    Number.isFinite(numericTimestamp) && numericTimestamp > 0
                        ? numericTimestamp
                        : new Date(
                              order.archivedAt || order.sentToMagazynAt || order.lastModified || 0,
                          ).getTime();
                return Number.isFinite(timestamp) && timestamp >= archiveCutoff;
            });
            addOrders(recentArchiveOrders, true);

            const orderItems = {};
            const orderIds = [...new Set(allOrders.map((order) => order.id).filter(Boolean))];
            const batchSize = 250;
            for (let index = 0; index < orderIds.length; index += batchSize) {
                Object.assign(orderItems, await getOrderItemsBatch(orderIds.slice(index, index + batchSize)));
            }

            const companyOrders = {};
            const productStats = {};
            const monthlyOrders = {};
            const companyDates = {};
            const completionTimes = [];
            const trendData = {};
            let filteredOrderCount = 0;
            let warehouseOrderCount = 0;

            let knownCompanies = [];
            try {
                knownCompanies = await getKnownContractorCompanies();
            } catch (error) {
                console.error('Error reading known companies:', error);
            }

            knownCompanies.sort((first, second) => second.key.length - first.key.length);

            allOrders.forEach((order) => {
                const orderName = order.name || order.Nazwa || '';
                let company =
                    order.company ||
                    orderName.replace(/\s*\d{1,2}[\.\-\/]\d{1,2}[\.\-\/]\d{2,4}\s*/g, '').trim() ||
                    'Nieznana';

                const orderNameLower = orderName.toLowerCase();

                for (const known of knownCompanies) {
                    if (orderNameLower.includes(known.key)) {
                        company = known.name;
                        break;
                    }
                }

                const companyKey = company.toLowerCase().trim();
                let orderDate = null;
                const dateMatch = orderName.match(/(\d{1,2})[\.\-\/](\d{1,2})[\.\-\/](\d{2,4})/);
                if (dateMatch) {
                    let [, day, month, year] = dateMatch;
                    if (year.length === 2) year = '20' + year;
                    const parsedDate = new Date(parseInt(year, 10), parseInt(month, 10) - 1, parseInt(day, 10));
                    const now = new Date();
                    const twoYearsAgo = new Date(
                        now.getFullYear() - 2,
                        now.getMonth(),
                        now.getDate(),
                    );
                    if (
                        parsedDate <= now &&
                        parsedDate >= twoYearsAgo &&
                        !Number.isNaN(parsedDate.getTime())
                    ) {
                        orderDate = parsedDate;
                    }
                }
                if (!orderDate && order.lastModified) {
                    orderDate = new Date(order.lastModified);
                } else if (!orderDate && order.archivedAt) {
                    orderDate = new Date(order.archivedAt);
                } else if (!orderDate && order.createdAt) {
                    orderDate = new Date(order.createdAt);
                }

                const items = orderItems[order.id] || [];
                const latestItemFinishedAt = latestValidDate(
                    items.map((item) => item.finishedAt || item['Data Gotowe'] || item.finishedAtText),
                );
                const activityDate = latestValidDate([
                    order.sentToMagazynAt,
                    order.archivedAtTimestamp,
                    order.archivedAt,
                    order.lastModified,
                    latestItemFinishedAt,
                    order.createdAt,
                ]);

                if (statsResetAt && (!activityDate || activityDate < statsResetAt)) {
                    return;
                }

                if ((dateRange.from || dateRange.to) && !isDateInRange(orderDate || activityDate, dateRange)) {
                    return;
                }

                filteredOrderCount++;

                if (!companyOrders[companyKey]) {
                    companyOrders[companyKey] = {
                        name: company,
                        orders: [],
                        totalQty: 0,
                        orderCount: 0,
                    };
                }
                companyOrders[companyKey].orderCount++;

                if (!companyDates[companyKey]) companyDates[companyKey] = { name: company, dates: [] };
                if (orderDate && !Number.isNaN(orderDate.getTime())) {
                    companyDates[companyKey].dates.push(orderDate.toISOString().slice(0, 10));
                }

                if (orderDate && !Number.isNaN(orderDate.getTime())) {
                    const monthKey = orderDate.toISOString().slice(0, 7);
                    if (!monthlyOrders[monthKey]) {
                        monthlyOrders[monthKey] = { orderCount: 0, productQty: 0 };
                    }
                    monthlyOrders[monthKey].orderCount++;

                    if (!trendData[monthKey]) trendData[monthKey] = { newOrders: 0, completedOrders: 0 };
                    trendData[monthKey].newOrders++;
                }

                if (order.archivedAt || order.sentToMagazynAt) {
                    const completionDate = new Date(order.sentToMagazynAt || order.archivedAt);
                    if (orderDate && !Number.isNaN(orderDate.getTime()) && !Number.isNaN(completionDate.getTime())) {
                        const diffDays = Math.max(
                            0,
                            Math.round((completionDate - orderDate) / (1000 * 60 * 60 * 24)),
                        );
                        if (diffDays < 365) completionTimes.push(diffDays);
                    }
                }

                if (order._isArchived && order.archivedAt) {
                    const archiveMonth = order.archivedAt.slice(0, 7);
                    if (!trendData[archiveMonth]) trendData[archiveMonth] = { newOrders: 0, completedOrders: 0 };
                    trendData[archiveMonth].completedOrders++;
                }

                items.forEach((item) => {
                    const qty = parseInt(item['Ilość'] || item.Ilość || item.quantity || 0, 10) || 0;
                    const sku = item.SKU || item.Kod || item.sku || 'unknown';
                    const model = item.Model || item.model || item.Nazwa || sku;

                    companyOrders[companyKey].totalQty += qty;

                    if (!productStats[sku]) {
                        productStats[sku] = { sku, model, totalQty: 0, orderCount: 0, months: {} };
                    }
                    productStats[sku].totalQty += qty;
                    productStats[sku].orderCount++;

                    if (orderDate && !Number.isNaN(orderDate.getTime())) {
                        const monthKey = orderDate.toISOString().slice(0, 7);
                        if (!productStats[sku].months[monthKey]) productStats[sku].months[monthKey] = 0;
                        productStats[sku].months[monthKey] += qty;

                        if (monthlyOrders[monthKey]) monthlyOrders[monthKey].productQty += qty;
                    }
                });
            });

            warehouseOrderCount = await addWarehouseStatistics({
                companyOrders,
                productStats,
                monthlyOrders,
                companyDates,
                completionTimes,
                dateRange,
                department: deptFilter,
                knownCompanies,
                statsResetAt,
                trendData,
            });

            const weeklyCompletedProducts = await getWeeklyCompletedProducts({
                department: deptFilter,
                dateRange,
                statsResetAt,
            });

            const avgCompletionDays =
                completionTimes.length > 0
                    ? Math.round(completionTimes.reduce((sum, days) => sum + days, 0) / completionTimes.length)
                    : 0;

            const topCompaniesByOrders = Object.values(companyOrders).sort(
                (first, second) => second.orderCount - first.orderCount,
            );

            const topCompaniesByQty = Object.values(companyOrders).sort(
                (first, second) => second.totalQty - first.totalQty,
            );

            const topProducts = Object.values(productStats)
                .sort((first, second) => second.totalQty - first.totalQty)
                .slice(0, 70);

            const monthlyData = Object.keys(monthlyOrders).sort().map((month) => ({
                month,
                ...monthlyOrders[month],
            }));

            const sortedTrendData = Object.keys(trendData).sort().map((month) => ({
                month,
                ...trendData[month],
            }));

            const companySeasonality = Object.values(companyDates)
                .filter((company) => company.dates.length > 0)
                .sort((first, second) => second.dates.length - first.dates.length);

            callback(null, {
                totalOrders: filteredOrderCount + warehouseOrderCount,
                totalProducts: Object.values(productStats).reduce((sum, product) => sum + product.totalQty, 0),
                avgCompletionDays,
                topCompaniesByOrders,
                topCompaniesByQty,
                topProducts,
                monthlyData,
                weeklyCompletedProducts,
                trendData: sortedTrendData,
                companySeasonality,
                allProducts: Object.values(productStats),
                resetAt: statsResetAt ? statsResetAt.toISOString() : null,
            });
        } catch (error) {
            console.error('Error generating admin statistics:', error);
            callback(serviceError(500, 'Failed to generate statistics', error));
        }
    }

    return {
        createStatsHandlers,
        clearProductStats,
        getCompanyStats,
        saveCompanyStats,
        getAdminStatistics,
    };
}

module.exports = createStatsService;
