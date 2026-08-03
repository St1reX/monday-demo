const { prisma } = require('../../src/config/prisma');

function normalizeSku(value) {
    if (value === null || value === undefined) return '';
    return String(value).trim().toUpperCase();
}

function parseArgs(argv) {
    const env = process.env;
    const skuArg = argv.find((arg) => arg.startsWith('--sku='));
    const limitArg = argv.find((arg) => arg.startsWith('--limit='));
    const args = {
        csv: argv.includes('--csv') || env.npm_config_csv === 'true',
        json: argv.includes('--json') || env.npm_config_json === 'true',
        sku: normalizeSku(skuArg ? skuArg.slice('--sku='.length) : env.npm_config_sku || ''),
        limit: 0,
    };

    const limitValue = limitArg ? limitArg.slice('--limit='.length) : env.npm_config_limit;
    const limit = Number.parseInt(limitValue || '', 10);
    args.limit = Number.isFinite(limit) && limit > 0 ? limit : 0;

    return args;
}

function csvValue(value) {
    const text = value === null || value === undefined ? '' : String(value);
    return `"${text.replace(/"/g, '""')}"`;
}

function formatDate(value) {
    return value instanceof Date ? value.toISOString() : '';
}

function sourceDetailsText(value) {
    if (!value) return '';
    if (typeof value === 'string') return value;
    return JSON.stringify(value);
}

function toRow(product, normalizedSku, duplicateCount) {
    return {
        normalizedSku,
        duplicateCount,
        id: product.id,
        storedSku: product.skuCode,
        departmentId: product.departmentId,
        departmentSlug: product.department?.slug || '',
        departmentName: product.department?.name || '',
        departmentShortcut: product.department?.shortcut || '',
        model: product.model,
        dimension: product.dimension || '',
        weightKg: product.weightKg ?? '',
        assignedTo: product.assignedTo?.username || '',
        sourceDetails: sourceDetailsText(product.sourceDetails),
        createdAt: formatDate(product.createdAt),
        updatedAt: formatDate(product.updatedAt),
    };
}

function groupDuplicateProducts(products) {
    const groups = new Map();

    products.forEach((product) => {
        const normalizedSku = normalizeSku(product.skuCode);
        if (!normalizedSku) return;
        if (!groups.has(normalizedSku)) groups.set(normalizedSku, []);
        groups.get(normalizedSku).push(product);
    });

    return [...groups.entries()]
        .filter(([, group]) => group.length > 1)
        .sort(([leftSku], [rightSku]) => leftSku.localeCompare(rightSku, 'pl'));
}

function printHumanReport(groups, rows) {
    console.log('\n=== Duplicate product SKU report ===');
    console.log(`Duplicate SKU groups: ${groups.length}`);
    console.log(`Product records in duplicate groups: ${rows.length}`);

    groups.forEach((group) => {
        console.log(`\n${group.normalizedSku} (${group.count} records)`);
        group.products.forEach((product) => {
            const department = product.departmentSlug
                ? `${product.departmentSlug}${product.departmentShortcut ? `/${product.departmentShortcut}` : ''}`
                : `department_id=${product.departmentId}`;
            console.log(
                `- #${product.id} ${department} | stored SKU: ${product.storedSku} | model: ${product.model || '-'} | dimension: ${product.dimension || '-'}`,
            );
        });
    });
}

function printCsv(rows) {
    const headers = [
        'normalizedSku',
        'duplicateCount',
        'id',
        'storedSku',
        'departmentId',
        'departmentSlug',
        'departmentName',
        'departmentShortcut',
        'model',
        'dimension',
        'weightKg',
        'assignedTo',
        'sourceDetails',
        'createdAt',
        'updatedAt',
    ];

    console.log(headers.join(','));
    rows.forEach((row) => {
        console.log(headers.map((header) => csvValue(row[header])).join(','));
    });
}

async function findDuplicateProductSkus(options = {}) {
    const products = await prisma.product.findMany({
        include: {
            department: {
                select: {
                    id: true,
                    slug: true,
                    name: true,
                    shortcut: true,
                },
            },
            assignedTo: {
                select: {
                    username: true,
                },
            },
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
    const duplicates = groupDuplicateProducts(filteredProducts);
    const limitedDuplicates = options.limit ? duplicates.slice(0, options.limit) : duplicates;
    const rows = limitedDuplicates.flatMap(([normalizedSku, group]) =>
        group.map((product) => toRow(product, normalizedSku, group.length)),
    );

    return {
        duplicateGroupCount: duplicates.length,
        shownGroupCount: limitedDuplicates.length,
        duplicateRecordCount: duplicates.reduce((sum, [, group]) => sum + group.length, 0),
        rows,
        groups: limitedDuplicates.map(([normalizedSku, group]) => ({
            normalizedSku,
            count: group.length,
            products: group.map((product) => toRow(product, normalizedSku, group.length)),
        })),
    };
}

if (require.main === module) {
    const options = parseArgs(process.argv.slice(2));

    findDuplicateProductSkus(options)
        .then((result) => {
            if (options.json) {
                console.log(JSON.stringify(result, null, 2));
                return;
            }

            if (options.csv) {
                printCsv(result.rows);
                return;
            }

            printHumanReport(result.groups, result.rows);

            if (result.shownGroupCount < result.duplicateGroupCount) {
                console.log(`\nShowing ${result.shownGroupCount} of ${result.duplicateGroupCount} groups. Increase --limit or omit it.`);
            }
        })
        .catch((error) => {
            console.error(error);
            process.exitCode = 1;
        })
        .finally(async () => {
            await prisma.$disconnect();
        });
}

module.exports = findDuplicateProductSkus;
