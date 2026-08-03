require('dotenv').config();

const { prisma } = require('../../src/config/prisma');

const ORDER_CONTRACTORS = [
    { name: 'Polcar', photo: 'Polcar.png' },
    { name: 'Intercars', photo: 'Intercars.png' },
    { name: 'Intercars Rumunia', photo: 'Intercars Rumunia.png' },
    { name: 'EasyParts', photo: 'EasyParts.png' },
    { name: 'EBH', photo: 'EBH.png' },
    { name: 'Remparta', photo: 'Remparta.png' },
    { name: 'Shodi', photo: 'Shodi.png' },
    { name: '4Cars', photo: '4cars.png' },
    { name: 'Signeda', photo: 'Signeda.png' },
    { name: 'CentralPanels', photo: 'CentralPanels.png' },
    { name: 'Tescar', photo: 'Tescar.png' },
    { name: 'ACI-Auto', photo: 'ACI-Auto.png' },
    { name: 'Komir', photo: 'Polcar.png' },
    { name: 'Klokkerholm', photo: 'Klokkerholm.png' },
    { name: 'G-13', photo: 'g-13.png' },
    { name: 'Inne', photo: 'Inne.png' },
];

function normalizeKey(value) {
    return String(value || '')
        .trim()
        .toLowerCase();
}

async function seedContractors() {
    if (!prisma.orderContractor) {
        throw new Error('Prisma Client does not include orderContractor. Run `npx prisma generate` after applying the schema change.');
    }

    const contractorsByKey = new Map();

    for (const [index, contractor] of ORDER_CONTRACTORS.entries()) {
        const saved = await prisma.orderContractor.upsert({
            where: {
                name: contractor.name,
            },
            create: {
                name: contractor.name,
                photo: contractor.photo,
                sortOrder: index,
            },
            update: {
                photo: contractor.photo,
                active: true,
                sortOrder: index,
            },
            select: { id: true, name: true },
        });
        contractorsByKey.set(normalizeKey(saved.name), saved);
    }

    return contractorsByKey;
}

async function mapExistingOrders(contractorsByKey) {
    const orders = await prisma.order.findMany({
        where: {
            contractorId: null,
            company: { not: null },
        },
        select: {
            id: true,
            company: true,
        },
    });

    let mappedOrders = 0;
    for (const order of orders) {
        const contractor = contractorsByKey.get(normalizeKey(order.company));
        if (!contractor) continue;

        await prisma.order.update({
            where: { id: order.id },
            data: {
                contractorId: contractor.id,
                company: contractor.name,
            },
        });
        mappedOrders++;
    }

    return mappedOrders;
}

async function main() {
    const contractorsByKey = await seedContractors();
    const mappedOrders = await mapExistingOrders(contractorsByKey);

    console.log(`
Order contractors seed finished.
Contractors seeded: ${contractorsByKey.size}
Orders mapped:      ${mappedOrders}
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
