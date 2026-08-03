const { prisma } = require('../../src/config/prisma');
const {
    BASELINE_DEPARTMENT_ACCESS,
    BASELINE_MODULE_ACCESS,
    DEFAULT_APP_MODULES,
    GLOBAL_SCOPE,
    isSuperAccessUsername,
} = require('../../src/modules/permissions/access.constants');

async function seedModules() {
    const activeModuleSlugs = DEFAULT_APP_MODULES.map((module) => module.slug);

    await prisma.appModule.updateMany({
        where: {
            slug: { notIn: activeModuleSlugs },
        },
        data: { active: false },
    });

    await prisma.appModule.createMany({
        data: DEFAULT_APP_MODULES.map((module) => ({
            slug: module.slug,
            name: module.name,
            description: module.description,
            sortOrder: module.sortOrder,
            active: true,
        })),
        skipDuplicates: true,
    });

    await Promise.all(
        DEFAULT_APP_MODULES.map((module) =>
            prisma.appModule.update({
                where: { slug: module.slug },
                data: {
                    name: module.name,
                    description: module.description,
                    sortOrder: module.sortOrder,
                    active: true,
                },
            }),
        ),
    );
}

async function seedDefaultUserAccess() {
    const [users, departments, modules] = await Promise.all([
        prisma.appUser.findMany({
            select: {
                id: true,
                username: true,
                department: true,
            },
        }),
        prisma.department.findMany({
            where: { active: 1 },
            select: {
                id: true,
                slug: true,
            },
        }),
        prisma.appModule.findMany({
            where: { active: true },
            select: {
                id: true,
                slug: true,
            },
        }),
    ]);

    const departmentBySlug = new Map(departments.map((department) => [department.slug, department]));
    const moduleBySlug = new Map(modules.map((module) => [module.slug, module]));

    for (const user of users) {
        if (isSuperAccessUsername(user.username)) {
            await grantFullAccess(user, departments, modules);
            continue;
        }

        await grantBaselineAccess(user, departmentBySlug, moduleBySlug);
    }
}

async function grantBaselineAccess(user, departmentBySlug, moduleBySlug) {
    await prisma.$transaction([
        prisma.userModuleAccess.deleteMany({ where: { userId: user.id } }),
        prisma.userDepartmentAccess.deleteMany({ where: { userId: user.id } }),
    ]);

    await prisma.appUser.update({
        where: { id: user.id },
        data: { department: 'progi' },
    });

    for (const access of BASELINE_DEPARTMENT_ACCESS) {
        const department = departmentBySlug.get(access.departmentSlug);
        if (!department) continue;

        await prisma.userDepartmentAccess.upsert({
            where: {
                userId_departmentId: {
                    userId: user.id,
                    departmentId: department.id,
                },
            },
            create: {
                userId: user.id,
                departmentId: department.id,
                accessLevel: access.accessLevel,
            },
            update: {
                accessLevel: access.accessLevel,
            },
        });
    }

    for (const access of BASELINE_MODULE_ACCESS) {
        const module = moduleBySlug.get(access.moduleSlug);
        if (!module) continue;

        await prisma.userModuleAccess.upsert({
            where: {
                userId_moduleId_scopeKey: {
                    userId: user.id,
                    moduleId: module.id,
                    scopeKey: GLOBAL_SCOPE,
                },
            },
            create: {
                userId: user.id,
                moduleId: module.id,
                scopeKey: GLOBAL_SCOPE,
                accessLevel: access.accessLevel,
            },
            update: {
                departmentId: null,
                accessLevel: access.accessLevel,
            },
        });
    }
}

async function grantFullAccess(user, departments, modules) {
    await prisma.$transaction([
        prisma.userModuleAccess.deleteMany({ where: { userId: user.id } }),
        prisma.userDepartmentAccess.deleteMany({ where: { userId: user.id } }),
    ]);

    await prisma.appUser.update({
        where: { id: user.id },
        data: {
            department: 'all',
        },
    });

    for (const department of departments) {
        await prisma.userDepartmentAccess.upsert({
            where: {
                userId_departmentId: {
                    userId: user.id,
                    departmentId: department.id,
                },
            },
            create: {
                userId: user.id,
                departmentId: department.id,
                accessLevel: 'manage',
            },
            update: {
                accessLevel: 'manage',
            },
        });
    }

    for (const module of modules) {
        await prisma.userModuleAccess.upsert({
            where: {
                userId_moduleId_scopeKey: {
                    userId: user.id,
                    moduleId: module.id,
                    scopeKey: GLOBAL_SCOPE,
                },
            },
            create: {
                userId: user.id,
                moduleId: module.id,
                scopeKey: GLOBAL_SCOPE,
                accessLevel: 'manage',
            },
            update: {
                departmentId: null,
                accessLevel: 'manage',
            },
        });
    }
}

async function main() {
    await seedModules();
    await seedDefaultUserAccess();
    console.log('Access control catalog and default user access seeded.');
}

main()
    .catch((error) => {
        console.error(error);
        process.exitCode = 1;
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
