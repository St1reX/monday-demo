const xlsx = require('xlsx');
const { prisma } = require('../../src/config/prisma');
const path = require('path');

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

function normalizeNumber(value) {
    if (value === null || value === undefined || value === '') return null;

    const normalized = Number(String(value).replace(',', '.'));

    return Number.isNaN(normalized) ? null : normalized;
}

async function seedProductsFromXlsx(productsFilePath, weightsFilePath) {
    const stats = {
        products: {
            total: 0,
            created: 0,
            skippedExists: 0,
            skippedNoSku: 0,
            noDepartment: 0,
        },
        weights: {
            total: 0,
            updated: 0,
            skippedNoSku: 0,
            skippedNoWeight: 0,
            skippedNoProduct: 0,
            skippedHasWeight: 0,
        },
        sourceDetails: {
            total: 0,
            updated: 0,
            skippedNoSku: 0,
            skippedNoProduct: 0,
            skippedHasSourceDetails: 0,
        },
    };

    console.log('\n=== Seeder produktów XLSX ===');

    const productRows = readXlsxRows(productsFilePath);
    const weightRows = readXlsxRows(weightsFilePath);

    const departments = await prisma.department.findMany({
        select: {
            id: true,
            shortcut: true,
        },
    });

    const departmentsByShortcut = new Map(
        departments.map((department) => [
            normalizeString(department.shortcut)?.toUpperCase(),
            department.id,
        ]),
    );

    console.log(`Załadowano ${productRows.length} wierszy produktów.`);
    console.log(`Załadowano ${weightRows.length} wierszy wag.`);
    console.log(`Załadowano ${departments.length} działów.`);

    console.log('\n=== Etap 1: Import produktów ===');

    for (const row of productRows) {
        stats.products.total++;

        const name = normalizeString(row['Nazwa']);
        const brand = normalizeString(row['Marka']);
        const skuCode = normalizeString(row['SKU']);
        const departmentShortcut = normalizeString(row['Dział'])?.toUpperCase();

        if (!skuCode) {
            stats.products.skippedNoSku++;
            continue;
        }

        const existingProduct = await prisma.product.findUnique({
            where: {
                skuCode: skuCode,
            },
            select: {
                id: true,
            },
        });

        if (existingProduct) {
            stats.products.skippedExists++;
            continue;
        }

        const departmentId = departmentShortcut
            ? departmentsByShortcut.get(departmentShortcut) || null
            : null;

        if (departmentShortcut && !departmentId) {
            stats.products.noDepartment++;

            console.warn(
                `[WARN] Nie znaleziono działu "${departmentShortcut}" dla SKU: ${skuCode}`,
            );
        }

        const model = [brand, name].filter(Boolean).join(' ') || null;

        await prisma.product.create({
            data: {
                model,
                skuCode: skuCode,
                departmentId: departmentId,
            },
        });

        stats.products.created++;

        if (stats.products.created % 500 === 0) {
            console.log(`Dodano ${stats.products.created} produktów...`);
        }
    }

    console.log('\n=== Etap 2: Import wag ===');

    for (const row of weightRows) {
        stats.weights.total++;

        const skuCode = normalizeString(row['NumerKatalogowy']);
        const weight = normalizeNumber(row['WagaKG']);

        if (!skuCode) {
            stats.weights.skippedNoSku++;
            continue;
        }

        if (weight === null) {
            stats.weights.skippedNoWeight++;
            continue;
        }

        const product = await prisma.product.findUnique({
            where: {
                skuCode: skuCode,
            },
            select: {
                id: true,
                weightKg: true,
            },
        });

        if (!product) {
            stats.weights.skippedNoProduct++;
            continue;
        }

        if (product.weightKg !== null && product.weightKg !== undefined) {
            stats.weights.skippedHasWeight++;
            continue;
        }

        await prisma.product.update({
            where: {
                id: product.id,
            },
            data: {
                weightKg: weight,
            },
        });

        stats.weights.updated++;

        if (stats.weights.updated % 500 === 0) {
            console.log(`Uzupełniono ${stats.weights.updated} wag...`);
        }
    }

    console.log('\n=== Etap 3: Uzupełnianie sourceDetails ===');

    for (const row of weightRows) {
        stats.sourceDetails.total++;

        const skuCode = normalizeString(row['NumerKatalogowy']);
        const weight = normalizeNumber(row['WagaKG']);

        if (!skuCode) {
            stats.sourceDetails.skippedNoSku++;
            continue;
        }

        const product = await prisma.product.findUnique({
            where: {
                skuCode: skuCode,
            },
            select: {
                id: true,
                model: true,
                sourceDetails: true,
            },
        });

        if (!product) {
            stats.sourceDetails.skippedNoProduct++;
            continue;
        }

        if (product.sourceDetails !== null && product.sourceDetails !== undefined) {
            stats.sourceDetails.skippedHasSourceDetails++;
            continue;
        }

        await prisma.product.update({
            where: {
                id: product.id,
            },
            data: {
                sourceDetails: {
                    SKU: skuCode,
                    Waga: weight,
                    'szt.': '',
                    Model: product.model,
                },
            },
        });

        stats.sourceDetails.updated++;

        if (stats.sourceDetails.updated % 500 === 0) {
            console.log(`Uzupełniono ${stats.sourceDetails.updated} sourceDetails...`);
        }
    }

    console.log(`
========================================
Seeder zakończony.

Produkty:
  Wierszy w pliku:       ${stats.products.total}
  Dodano:                ${stats.products.created}
  Pominięto - istnieją:  ${stats.products.skippedExists}
  Pominięto - brak SKU:  ${stats.products.skippedNoSku}
  Brak działu:           ${stats.products.noDepartment}

Wagi:
  Wierszy w pliku:       ${stats.weights.total}
  Zaktualizowano:        ${stats.weights.updated}
  Pominięto - brak SKU:  ${stats.weights.skippedNoSku}
  Pominięto - brak wagi: ${stats.weights.skippedNoWeight}
  Pominięto - brak prod: ${stats.weights.skippedNoProduct}
  Pominięto - ma wagę:   ${stats.weights.skippedHasWeight}

SourceDetails:
  Wierszy w pliku:       ${stats.sourceDetails.total}
  Zaktualizowano:        ${stats.sourceDetails.updated}
  Pominięto - brak SKU:  ${stats.sourceDetails.skippedNoSku}
  Pominięto - brak prod: ${stats.sourceDetails.skippedNoProduct}
  Pominięto - istnieje:  ${stats.sourceDetails.skippedHasSourceDetails}
========================================
`);
}

seedProductsFromXlsx(
    './scripts/seeders/data-sources/products.xlsx',
    './scripts/seeders/data-sources/productsWeight.xlsx',
)
    .catch(console.error)
    .finally(async () => {
        await prisma.$disconnect();
    });

module.exports = seedProductsFromXlsx;
