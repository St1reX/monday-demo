const { prisma } = require('../../src/config/prisma');

function normalizeSku(value) {
    if (value === null || value === undefined) return '';
    return String(value).trim().toUpperCase();
}

function isFilled(value) {
    if (value === null || value === undefined) return false;
    if (typeof value === 'string') return value.trim() !== '';
    if (typeof value === 'number') return Number.isFinite(value) && value !== 0;
    if (typeof value === 'boolean') return value === true;
    if (Array.isArray(value)) return value.length > 0;
    if (typeof value === 'object') return Object.keys(value).length > 0;
    return Boolean(value);
}

function dataScore(product) {
    return [
        product.model,
        product.dimension,
        product.imagePath,
        product.weightKg,
        product.assignedToId,
        product.isSs,
        product.manufacturing,
        product.sourceDetails,
    ].filter(isFilled).length;
}

function productTimestamp(product) {
    return product.updatedAt?.getTime?.() || product.createdAt?.getTime?.() || 0;
}

function pickWinner(products) {
    return [...products].sort((left, right) => {
        const scoreDiff = dataScore(right) - dataScore(left);
        if (scoreDiff !== 0) return scoreDiff;

        const timeDiff = productTimestamp(right) - productTimestamp(left);
        if (timeDiff !== 0) return timeDiff;

        return right.id - left.id;
    })[0];
}

function groupDuplicateProducts(products) {
    const groups = new Map();
    products.forEach((product) => {
        const sku = normalizeSku(product.skuCode);
        if (!sku) return;
        if (!groups.has(sku)) groups.set(sku, []);
        groups.get(sku).push(product);
    });

    return [...groups.entries()]
        .filter(([, group]) => group.length > 1)
        .sort(([leftSku], [rightSku]) => leftSku.localeCompare(rightSku, 'pl'));
}

function mergeJson(winnerValue, loserValues, loserIds) {
    const winnerObject = winnerValue && typeof winnerValue === 'object' && !Array.isArray(winnerValue)
        ? { ...winnerValue }
        : {};
    const merged = { ...winnerObject };

    loserValues.forEach((value) => {
        if (!value || typeof value !== 'object' || Array.isArray(value)) return;
        Object.entries(value).forEach(([key, entry]) => {
            if (!isFilled(merged[key]) && isFilled(entry)) merged[key] = entry;
        });
    });

    const previousDuplicateIds = Array.isArray(merged.mergedDuplicateProductIds)
        ? merged.mergedDuplicateProductIds
        : [];
    merged.mergedDuplicateProductIds = [...new Set([...previousDuplicateIds, ...loserIds])];
    merged.mergedDuplicateProductMergedAt = new Date().toISOString();

    return Object.keys(merged).length ? merged : undefined;
}

function buildWinnerUpdate(winner, losers) {
    const data = {};
    const sourceLosers = losers.map((product) => product.sourceDetails);
    const loserIds = losers.map((product) => product.id);

    for (const field of ['model', 'dimension', 'imagePath', 'weightKg', 'assignedToId', 'manufacturing']) {
        if (isFilled(winner[field])) continue;
        const donor = losers.find((product) => isFilled(product[field]));
        if (donor) data[field] = donor[field];
    }

    if (!winner.isSs && losers.some((product) => product.isSs)) data.isSs = true;

    const mergedSourceDetails = mergeJson(winner.sourceDetails, sourceLosers, loserIds);
    if (mergedSourceDetails) data.sourceDetails = mergedSourceDetails;

    return data;
}

async function mergeProductStats(tx, winnerId, loserIds) {
    const stats = await tx.productStats.findMany({
        where: { productId: { in: [winnerId, ...loserIds] } },
    });
    if (!stats.length) return;

    const totalFromShortages = stats.reduce((sum, row) => sum + row.totalFromShortages, 0);
    const totalFromWholesale = stats.reduce((sum, row) => sum + row.totalFromWholesale, 0);

    await tx.productStats.deleteMany({
        where: { productId: { in: loserIds } },
    });

    await tx.productStats.upsert({
        where: { productId: winnerId },
        create: {
            productId: winnerId,
            totalFromShortages,
            totalFromWholesale,
        },
        update: {
            totalFromShortages,
            totalFromWholesale,
        },
    });
}

async function mergeDuplicateGroup(tx, sku, products, { dryRun }) {
    const winner = pickWinner(products);
    const losers = products.filter((product) => product.id !== winner.id);
    const loserIds = losers.map((product) => product.id);
    const winnerUpdate = buildWinnerUpdate(winner, losers);

    const plan = {
        sku,
        winner: {
            id: winner.id,
            score: dataScore(winner),
            department: winner.department?.slug || '',
            model: winner.model,
            updatedAt: winner.updatedAt,
        },
        losers: losers.map((product) => ({
            id: product.id,
            score: dataScore(product),
            department: product.department?.slug || '',
            model: product.model,
            updatedAt: product.updatedAt,
        })),
        winnerUpdate,
    };

    if (dryRun) return plan;

    if (Object.keys(winnerUpdate).length) {
        await tx.product.update({
            where: { id: winner.id },
            data: winnerUpdate,
        });
    }

    await tx.orderItem.updateMany({
        where: { productId: { in: loserIds } },
        data: { productId: winner.id },
    });
    await tx.warehouseOrderItem.updateMany({
        where: { productId: { in: loserIds } },
        data: { productId: winner.id },
    });
    await tx.brakiShortage.updateMany({
        where: { productId: { in: loserIds } },
        data: { productId: winner.id },
    });

    await mergeProductStats(tx, winner.id, loserIds);

    await tx.product.deleteMany({
        where: { id: { in: loserIds } },
    });

    return plan;
}

function parseArgs(argv) {
    const env = process.env;
    const skuArg = argv.find((arg) => arg.startsWith('--sku='));
    return {
        apply: argv.includes('--apply') || env.npm_config_apply === 'true',
        json: argv.includes('--json') || env.npm_config_json === 'true',
        sku: normalizeSku(skuArg ? skuArg.slice('--sku='.length) : env.npm_config_sku || ''),
    };
}

async function dedupeProductSkus(options = {}) {
    const dryRun = options.apply !== true;
    const products = await prisma.product.findMany({
        include: {
            department: { select: { slug: true, name: true, shortcut: true } },
        },
        orderBy: [
            { skuCode: 'asc' },
            { departmentId: 'asc' },
            { id: 'asc' },
        ],
    });
    const filteredProducts = options.sku
        ? products.filter((product) => normalizeSku(product.skuCode) === options.sku)
        : products;
    const duplicateGroups = groupDuplicateProducts(filteredProducts);

    const plans = [];
    if (dryRun) {
        for (const [sku, group] of duplicateGroups) {
            plans.push(await mergeDuplicateGroup(prisma, sku, group, { dryRun }));
        }
    } else {
        await prisma.$transaction(async (tx) => {
            for (const [sku, group] of duplicateGroups) {
                plans.push(await mergeDuplicateGroup(tx, sku, group, { dryRun }));
            }
        });
    }

    return {
        dryRun,
        duplicateGroupCount: duplicateGroups.length,
        deletedProductCount: plans.reduce((sum, plan) => sum + plan.losers.length, 0),
        plans,
    };
}

function printReport(result) {
    console.log('\n=== Product SKU dedupe ===');
    console.log(result.dryRun ? 'Mode: dry-run (add --apply to delete duplicates)' : 'Mode: apply');
    console.log(`Duplicate SKU groups: ${result.duplicateGroupCount}`);
    console.log(`Products to delete: ${result.deletedProductCount}`);

    result.plans.forEach((plan) => {
        console.log(`\n${plan.sku}`);
        console.log(`KEEP #${plan.winner.id} ${plan.winner.department} score=${plan.winner.score} model=${plan.winner.model || '-'}`);
        plan.losers.forEach((loser) => {
            console.log(`DROP #${loser.id} ${loser.department} score=${loser.score} model=${loser.model || '-'}`);
        });
        if (Object.keys(plan.winnerUpdate).length) {
            console.log(`FILL winner fields: ${Object.keys(plan.winnerUpdate).join(', ')}`);
        }
    });
}

if (require.main === module) {
    const options = parseArgs(process.argv.slice(2));
    dedupeProductSkus(options)
        .then((result) => {
            if (options.json) {
                console.log(JSON.stringify(result, null, 2));
                return;
            }
            printReport(result);
        })
        .catch((error) => {
            console.error(error);
            process.exitCode = 1;
        })
        .finally(async () => {
            await prisma.$disconnect();
        });
}

module.exports = dedupeProductSkus;
