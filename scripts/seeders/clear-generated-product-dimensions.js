const { prisma } = require('../../src/config/prisma');

const GENERATED_DIMENSION_PART_PATTERN = /^(D|S|W): -?\d+(?:[.,]\d+)? cm$/;
const DIMENSION_LABEL_ORDER = ['D', 'S', 'W'];

function isGeneratedDimension(value) {
    if (value === null || value === undefined) return false;

    const parts = String(value).trim().split(', ');
    if (parts.length === 0) return false;

    let previousLabelIndex = -1;
    for (const part of parts) {
        const match = part.match(GENERATED_DIMENSION_PART_PATTERN);
        if (!match) return false;

        const labelIndex = DIMENSION_LABEL_ORDER.indexOf(match[1]);
        if (labelIndex <= previousLabelIndex) return false;
        previousLabelIndex = labelIndex;
    }

    return true;
}

async function clearGeneratedProductDimensions({ dryRun = false } = {}) {
    const stats = {
        checked: 0,
        matched: 0,
        cleared: 0,
    };

    console.log('\n=== Clear generated product dimensions ===');
    if (dryRun) console.log('Dry run: database will not be updated.');

    const products = await prisma.product.findMany({
        where: {
            dimension: {
                not: null,
            },
        },
        select: {
            id: true,
            skuCode: true,
            dimension: true,
            department: {
                select: {
                    slug: true,
                },
            },
        },
        orderBy: {
            id: 'asc',
        },
    });

    for (const product of products) {
        stats.checked++;

        if (!isGeneratedDimension(product.dimension)) continue;
        stats.matched++;

        if (stats.matched <= 20) {
            console.log(
                `[MATCH] ${product.department.slug}/${product.skuCode}: ${product.dimension}`,
            );
        }

        if (dryRun) continue;

        await prisma.product.update({
            where: {
                id: product.id,
            },
            data: {
                dimension: null,
            },
        });
        stats.cleared++;

        if (stats.cleared % 500 === 0) {
            console.log(`Cleared ${stats.cleared} generated dimensions...`);
        }
    }

    console.log(`
========================================
Generated dimension cleanup finished.

Checked: ${stats.checked}
Matched: ${stats.matched}
Cleared: ${stats.cleared}
========================================
`);

    return stats;
}

if (require.main === module) {
    clearGeneratedProductDimensions({ dryRun: process.argv.includes('--dry-run') })
        .catch((error) => {
            console.error(error);
            process.exitCode = 1;
        })
        .finally(async () => {
            await prisma.$disconnect();
        });
}

module.exports = clearGeneratedProductDimensions;
