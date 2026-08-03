const xlsx = require('xlsx');
const path = require('path');

const { prisma } = require('../../src/config/prisma');

const DEFAULT_PRODUCTS_FILE = './scripts/seeders/data-sources/products.xlsx';
const DEFAULT_DIMENSIONS_FILE = './scripts/seeders/data-sources/productsWeight.xlsx';
const DEPARTMENT_SHORTCUTS = {
    P: 'progi',
    B: 'blotniki',
    S: 'ss',
    O: 'opaski',
};

function resolveFilePath(filePath) {
    return path.isAbsolute(filePath) ? filePath : path.resolve(process.cwd(), filePath);
}

function readXlsxRows(filePath) {
    const workbook = xlsx.readFile(resolveFilePath(filePath));
    const sheetName = workbook.SheetNames[0];
    const sheet = workbook.Sheets[sheetName];

    return xlsx.utils.sheet_to_json(sheet, {
        defval: null,
    });
}

function normalizeString(value) {
    if (value === null || value === undefined) return null;

    const normalized = String(value).trim();

    return normalized.length ? normalized : null;
}

function normalizeNumberText(value) {
    if (value === null || value === undefined || value === '') return null;

    const normalized = String(value).trim().replace(',', '.');
    const number = Number(normalized);

    if (!Number.isFinite(number)) return null;
    return Number.isInteger(number) ? String(number) : String(number).replace(/\.?0+$/, '');
}

function resolveDepartmentSlug(value) {
    const shortcut = normalizeString(value)?.toUpperCase();
    if (!shortcut) return null;

    return DEPARTMENT_SHORTCUTS[shortcut] || shortcut.toLowerCase();
}

function createDimension(row) {
    const length = normalizeNumberText(row?.DlugoscCm);
    const width = normalizeNumberText(row?.SzerokoscCm);
    const height = normalizeNumberText(row?.WysokoscCm);

    if (!length && !width && !height) return null;

    return [
        length ? `D: ${length} cm` : null,
        width ? `S: ${width} cm` : null,
        height ? `W: ${height} cm` : null,
    ].filter(Boolean).join(', ');
}

function createRowsBySku(rows) {
    const rowsBySku = new Map();

    for (const row of rows) {
        const skuCode = normalizeString(row.NumerKatalogowy);
        const dimension = createDimension(row);

        if (!skuCode || !dimension || rowsBySku.has(skuCode)) continue;
        rowsBySku.set(skuCode, dimension);
    }

    return rowsBySku;
}

function createDepartmentsBySlug(departments) {
    return new Map(departments.map((department) => [department.slug, department.id]));
}

async function seedProductDimensionsFromXlsx(
    productsFilePath = DEFAULT_PRODUCTS_FILE,
    dimensionsFilePath = DEFAULT_DIMENSIONS_FILE,
    { dryRun = false } = {},
) {
    const stats = {
        productRows: 0,
        dimensionRows: 0,
        updated: 0,
        dryRunMatches: 0,
        skippedNoSku: 0,
        skippedNoDepartment: 0,
        skippedNoDimension: 0,
        skippedNoProduct: 0,
        skippedHasDimension: 0,
    };

    console.log('\n=== Product dimensions XLSX seeder ===');
    if (dryRun) console.log('Dry run: database will not be updated.');

    const productRows = readXlsxRows(productsFilePath);
    const dimensionRows = readXlsxRows(dimensionsFilePath);
    const dimensionsBySku = createRowsBySku(dimensionRows);

    stats.productRows = productRows.length;
    stats.dimensionRows = dimensionRows.length;

    const departments = await prisma.department.findMany({
        select: {
            id: true,
            slug: true,
        },
    });
    const departmentsBySlug = createDepartmentsBySlug(departments);

    for (const row of productRows) {
        const skuCode = normalizeString(row.SKU);
        if (!skuCode) {
            stats.skippedNoSku++;
            continue;
        }

        const departmentSlug = resolveDepartmentSlug(row['Dzial'] ?? row['Dział']);
        const departmentId = departmentSlug ? departmentsBySlug.get(departmentSlug) : null;

        if (!departmentId) {
            stats.skippedNoDepartment++;
            continue;
        }

        const dimension = dimensionsBySku.get(skuCode);
        if (!dimension) {
            stats.skippedNoDimension++;
            continue;
        }

        const product = await prisma.product.findUnique({
            where: { skuCode },
            select: {
                id: true,
                dimension: true,
            },
        });

        if (!product) {
            stats.skippedNoProduct++;
            continue;
        }

        if (normalizeString(product.dimension)) {
            stats.skippedHasDimension++;
            continue;
        }

        if (dryRun) {
            stats.dryRunMatches++;
            continue;
        }

        await prisma.product.update({
            where: {
                id: product.id,
            },
            data: {
                dimension,
            },
        });

        stats.updated++;

        if (stats.updated % 500 === 0) {
            console.log(`Updated ${stats.updated} product dimensions...`);
        }
    }

    console.log(`
========================================
Seeder finished.

Rows:
  Products file:           ${stats.productRows}
  Dimensions file:         ${stats.dimensionRows}

Results:
  Updated:                 ${stats.updated}
  Dry-run matches:         ${stats.dryRunMatches}
  Skipped - no SKU:        ${stats.skippedNoSku}
  Skipped - no department: ${stats.skippedNoDepartment}
  Skipped - no dimension:  ${stats.skippedNoDimension}
  Skipped - no product:    ${stats.skippedNoProduct}
  Skipped - already set:   ${stats.skippedHasDimension}
========================================
`);

    return stats;
}

if (require.main === module) {
    seedProductDimensionsFromXlsx(
        DEFAULT_PRODUCTS_FILE,
        DEFAULT_DIMENSIONS_FILE,
        { dryRun: process.argv.includes('--dry-run') },
    )
        .catch((error) => {
            console.error(error);
            process.exitCode = 1;
        })
        .finally(async () => {
            await prisma.$disconnect();
        });
}

module.exports = seedProductDimensionsFromXlsx;
