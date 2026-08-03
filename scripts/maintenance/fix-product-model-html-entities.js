const { prisma } = require('../../src/config/prisma');
const { normalizeHtmlText } = require('../../src/shared/text/html-entities');

const HTML_ENTITY_PATTERN = /&(?:#x[0-9a-f]+|#[0-9]+|[a-z][a-z0-9]+);/i;

function hasHtmlEntity(value) {
    return typeof value === 'string' && HTML_ENTITY_PATTERN.test(value);
}

function parseArgs(argv) {
    return {
        apply: argv.includes('--apply') || process.env.npm_config_apply === 'true',
        json: argv.includes('--json') || process.env.npm_config_json === 'true',
    };
}

async function fixProductModelHtmlEntities(options = {}) {
    const dryRun = options.apply !== true;
    const products = await prisma.product.findMany({
        select: {
            id: true,
            skuCode: true,
            model: true,
            department: {
                select: {
                    slug: true,
                },
            },
        },
        orderBy: [
            { departmentId: 'asc' },
            { skuCode: 'asc' },
            { id: 'asc' },
        ],
    });

    const changes = products
        .filter((product) => hasHtmlEntity(product.model))
        .map((product) => ({
            id: product.id,
            skuCode: product.skuCode,
            department: product.department?.slug || '',
            before: product.model,
            after: normalizeHtmlText(product.model) || product.model,
        }))
        .filter((change) => change.before !== change.after);

    if (!dryRun && changes.length > 0) {
        await prisma.$transaction(
            changes.map((change) => prisma.product.update({
                where: { id: change.id },
                data: { model: change.after },
            })),
        );
    }

    return {
        dryRun,
        scanned: products.length,
        changed: changes.length,
        changes,
    };
}

function printReport(result) {
    console.log('\n=== Product model HTML entities fix ===');
    console.log(result.dryRun ? 'Mode: dry-run (add --apply to update names)' : 'Mode: apply');
    console.log(`Scanned products: ${result.scanned}`);
    console.log(`Names to fix: ${result.changed}`);

    result.changes.slice(0, 50).forEach((change) => {
        console.log(`\n#${change.id} ${change.department}/${change.skuCode}`);
        console.log(`FROM: ${change.before}`);
        console.log(`TO:   ${change.after}`);
    });

    if (result.changes.length > 50) {
        console.log(`\n...and ${result.changes.length - 50} more. Use --json for full output.`);
    }
}

if (require.main === module) {
    const options = parseArgs(process.argv.slice(2));
    fixProductModelHtmlEntities(options)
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

module.exports = fixProductModelHtmlEntities;
