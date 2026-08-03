require('dotenv').config();

const { prisma } = require('../../src/config/prisma');
const createRelationalCuttingPalletsService = require('../../src/modules/orders/services/relational-cutting-pallets.service');

function parseJsonArray(value) {
    if (!value) return [];
    try {
        const parsed = JSON.parse(value);
        return Array.isArray(parsed) ? parsed : [];
    } catch (error) {
        return [];
    }
}

async function resetCuttingPallets() {
    await prisma.cuttingPalletItem.deleteMany({});
    await prisma.cuttingPallet.deleteMany({});
}

async function main() {
    const shouldReset = process.argv.includes('--reset-cutting-pallets');
    const service = createRelationalCuttingPalletsService({ db: { prisma } });
    const stats = {
        tabs: 0,
        pallets: 0,
        items: 0,
    };

    if (shouldReset) {
        console.log('Resetting relational cutting pallet tables...');
        await resetCuttingPallets();
    }

    const stores = await prisma.cuttingPalletStore.findMany({
        select: { tab: true, data: true },
        orderBy: { tab: 'asc' },
    });

    for (const store of stores) {
        const tab = store.tab || 'default';
        const pallets = parseJsonArray(store.data);
        await service.replace(tab, pallets);
        stats.tabs++;
        stats.pallets += pallets.length;
        stats.items += pallets.reduce(
            (sum, pallet) => sum + (Array.isArray(pallet?.items) ? pallet.items.length : 0),
            0,
        );
    }

    console.log(`
Relational cutting pallet mapper finished.
Tabs mapped:      ${stats.tabs}
Pallets mapped:   ${stats.pallets}
Items mapped:     ${stats.items}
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
