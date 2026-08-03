const { prisma } = require('../../src/config/prisma');

async function main() {
    const departments = await prisma.department.findMany({
        select: {
            id: true,
            name: true,
        },
    });

    await Promise.all(
        departments.map((department) =>
            prisma.department.update({
                where: {
                    id: department.id,
                },
                data: {
                    shortcut: department.name.charAt(0).toUpperCase(),
                },
            }),
        ),
    );

    console.log('Departments shortcuts seeded.');
}

main()
    .catch(console.error)
    .finally(async () => {
        await prisma.$disconnect();
    });
