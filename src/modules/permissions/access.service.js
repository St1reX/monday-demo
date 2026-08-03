const {
    ALL_DEPARTMENTS,
    DEFAULT_ACCESS_LEVEL,
    DEFAULT_APP_MODULES,
    DEPARTMENT_SCOPED_MODULES,
    GLOBAL_SCOPE,
    LEGACY_MODULE_BY_DEPARTMENT,
    departmentScopeKey,
    normalizeAccessLevel,
    normalizeSlug,
    splitLegacyDepartments,
} = require('./access.constants');

const LEVEL_RANK = Object.freeze({
    read: 1,
    write: 2,
    manage: 3,
});

function normalizeLevel(value) {
    const normalized = normalizeAccessLevel(value);
    return LEVEL_RANK[normalized] ? normalized : DEFAULT_ACCESS_LEVEL;
}

function hasAccessLevel(actual, required) {
    return LEVEL_RANK[normalizeLevel(actual)] >= LEVEL_RANK[normalizeLevel(required)];
}

function toLegacyDepartmentValue(departmentAccesses = []) {
    const activeAccesses = departmentAccesses.filter((access) => access && access.enabled !== false);
    if (activeAccesses.some((access) => access.departmentSlug === ALL_DEPARTMENTS)) return ALL_DEPARTMENTS;

    const slugs = activeAccesses
        .map((access) => normalizeSlug(access.departmentSlug || access.slug))
        .filter((slug) => slug && slug !== ALL_DEPARTMENTS);

    return [...new Set(slugs)].join(',');
}

function collectModuleSlugsForDepartment(departmentSlug) {
    return [
        ...DEPARTMENT_SCOPED_MODULES,
        ...(LEGACY_MODULE_BY_DEPARTMENT[departmentSlug] || []),
    ];
}

function userAccessInclude() {
    return {
        departmentAccesses: {
            include: {
                department: {
                    select: {
                        id: true,
                        slug: true,
                        name: true,
                    },
                },
            },
            orderBy: { departmentId: 'asc' },
        },
        moduleAccesses: {
            include: {
                module: {
                    select: {
                        id: true,
                        slug: true,
                        name: true,
                    },
                },
                department: {
                    select: {
                        id: true,
                        slug: true,
                        name: true,
                    },
                },
            },
            orderBy: [{ moduleId: 'asc' }, { scopeKey: 'asc' }],
        },
    };
}

function formatDepartmentAccess(access) {
    return {
        departmentId: access.departmentId,
        departmentSlug: access.department?.slug || null,
        departmentName: access.department?.name || null,
        accessLevel: access.accessLevel || DEFAULT_ACCESS_LEVEL,
    };
}

function formatModuleAccess(access) {
    return {
        moduleId: access.moduleId,
        moduleSlug: access.module?.slug || null,
        moduleName: access.module?.name || null,
        departmentId: access.departmentId || null,
        departmentSlug: access.department?.slug || null,
        departmentName: access.department?.name || null,
        scopeKey: access.scopeKey || GLOBAL_SCOPE,
        accessLevel: access.accessLevel || DEFAULT_ACCESS_LEVEL,
    };
}

function formatUserAccess(user) {
    return {
        departments: (user.departmentAccesses || []).map(formatDepartmentAccess),
        modules: (user.moduleAccesses || []).map(formatModuleAccess),
    };
}

function getUserAccess(user) {
    return {
        departments: Array.isArray(user?.access?.departments) ? user.access.departments : [],
        modules: Array.isArray(user?.access?.modules) ? user.access.modules : [],
    };
}

function hasUserDepartmentAccess(user, departmentSlug, requiredLevel = DEFAULT_ACCESS_LEVEL) {
    const normalizedDepartment = normalizeSlug(departmentSlug);
    if (!normalizedDepartment) return true;
    if (user?.department === ALL_DEPARTMENTS) return true;

    return getUserAccess(user).departments.some(
        (access) =>
            normalizeSlug(access.departmentSlug) === normalizedDepartment &&
            hasAccessLevel(access.accessLevel, requiredLevel),
    );
}

function hasUserModuleAccess(user, moduleSlug, requiredLevel = DEFAULT_ACCESS_LEVEL, departmentSlug = null) {
    const normalizedModule = normalizeSlug(moduleSlug);
    const normalizedDepartment = normalizeSlug(departmentSlug);
    const expectedDepartmentScope = normalizedDepartment ? departmentScopeKey(normalizedDepartment) : null;

    return getUserAccess(user).modules.some((access) => {
        if (normalizeSlug(access.moduleSlug) !== normalizedModule) return false;
        if (!hasAccessLevel(access.accessLevel, requiredLevel)) return false;

        if (!normalizedDepartment) return access.scopeKey === GLOBAL_SCOPE || !access.scopeKey;
        return access.scopeKey === GLOBAL_SCOPE || access.scopeKey === expectedDepartmentScope;
    });
}

async function ensureAccessCatalog(db) {
    const activeModuleSlugs = DEFAULT_APP_MODULES.map((module) => module.slug);

    await db.prisma.appModule.updateMany({
        where: {
            slug: { notIn: activeModuleSlugs },
        },
        data: { active: false },
    });

    await db.prisma.appModule.createMany({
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
            db.prisma.appModule.update({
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

async function getAccessOptions(db) {
    await ensureAccessCatalog(db);
    const [departments, modules] = await Promise.all([
        db.prisma.department.findMany({
            where: { active: 1 },
            orderBy: [{ name: 'asc' }, { slug: 'asc' }],
            select: {
                id: true,
                slug: true,
                name: true,
                shortcut: true,
            },
        }),
        db.prisma.appModule.findMany({
            where: { active: true },
            orderBy: [{ sortOrder: 'asc' }, { slug: 'asc' }],
            select: {
                id: true,
                slug: true,
                name: true,
                description: true,
                sortOrder: true,
            },
        }),
    ]);

    return { departments, modules };
}

async function syncUserAccessFromLegacyDepartment(db, userId, legacyDepartment, options = {}) {
    const normalizedDepartments = splitLegacyDepartments(legacyDepartment);
    if (!normalizedDepartments.length) return;

    if (options.skipIfAccessExists !== false) {
        const [departmentAccessCount, moduleAccessCount] = await Promise.all([
            db.prisma.userDepartmentAccess.count({ where: { userId } }),
            db.prisma.userModuleAccess.count({ where: { userId } }),
        ]);
        if (departmentAccessCount > 0 || moduleAccessCount > 0) return;
    }

    const { departments, modules } = await getAccessOptions(db);
    const departmentBySlug = new Map(departments.map((department) => [department.slug, department]));
    const moduleBySlug = new Map(modules.map((module) => [module.slug, module]));

    const grantsAllDepartments = normalizedDepartments.includes(ALL_DEPARTMENTS);
    const targetDepartmentSlugs = grantsAllDepartments
        ? departments.map((department) => department.slug)
        : normalizedDepartments.filter((slug) => departmentBySlug.has(slug));

    for (const departmentSlug of targetDepartmentSlugs) {
        const department = departmentBySlug.get(departmentSlug);
        if (!department) continue;

        await db.prisma.userDepartmentAccess.upsert({
            where: {
                userId_departmentId: {
                    userId,
                    departmentId: department.id,
                },
            },
            create: {
                userId,
                departmentId: department.id,
                accessLevel: DEFAULT_ACCESS_LEVEL,
            },
            update: {},
        });

        for (const moduleSlug of collectModuleSlugsForDepartment(departmentSlug)) {
            const module = moduleBySlug.get(moduleSlug);
            if (!module) continue;

            await db.prisma.userModuleAccess.upsert({
                where: {
                    userId_moduleId_scopeKey: {
                        userId,
                        moduleId: module.id,
                        scopeKey: GLOBAL_SCOPE,
                    },
                },
                create: {
                    userId,
                    moduleId: module.id,
                    scopeKey: GLOBAL_SCOPE,
                    accessLevel: DEFAULT_ACCESS_LEVEL,
                },
                update: {},
            });
        }
    }
}

async function replaceUserAccess(db, userId, { departmentAccesses, moduleAccesses, legacyDepartment }) {
    await ensureAccessCatalog(db);

    const options = await getAccessOptions(db);
    const departmentBySlug = new Map(options.departments.map((department) => [department.slug, department]));
    const moduleBySlug = new Map(options.modules.map((module) => [module.slug, module]));

    const hasStructuredAccess = Array.isArray(departmentAccesses) || Array.isArray(moduleAccesses);

    if (hasStructuredAccess) {
        await db.prisma.$transaction([
            db.prisma.userModuleAccess.deleteMany({ where: { userId } }),
            db.prisma.userDepartmentAccess.deleteMany({ where: { userId } }),
        ]);
    }

    if (Array.isArray(departmentAccesses)) {
        for (const access of departmentAccesses) {
            if (!access || access.enabled === false) continue;
            const departmentSlug = normalizeSlug(access.departmentSlug || access.slug);
            const department = departmentBySlug.get(departmentSlug);
            if (!department) continue;

            await db.prisma.userDepartmentAccess.create({
                data: {
                    userId,
                    departmentId: department.id,
                    accessLevel: normalizeAccessLevel(access.accessLevel),
                },
            });
        }
    }

    if (Array.isArray(moduleAccesses)) {
        for (const access of moduleAccesses) {
            if (!access || access.enabled === false) continue;
            const moduleSlug = normalizeSlug(access.moduleSlug || access.slug);
            const module = moduleBySlug.get(moduleSlug);
            if (!module) continue;

            await db.prisma.userModuleAccess.create({
                data: {
                    userId,
                    moduleId: module.id,
                    scopeKey: GLOBAL_SCOPE,
                    accessLevel: normalizeAccessLevel(access.accessLevel),
                },
            });
        }
    }

    if (!hasStructuredAccess && legacyDepartment !== undefined) {
        await db.prisma.$transaction([
            db.prisma.userModuleAccess.deleteMany({ where: { userId } }),
            db.prisma.userDepartmentAccess.deleteMany({ where: { userId } }),
        ]);
        await syncUserAccessFromLegacyDepartment(db, userId, legacyDepartment, {
            skipIfAccessExists: false,
        });
    }
}

module.exports = {
    formatUserAccess,
    getAccessOptions,
    hasAccessLevel,
    hasUserDepartmentAccess,
    hasUserModuleAccess,
    replaceUserAccess,
    syncUserAccessFromLegacyDepartment,
    toLegacyDepartmentValue,
    userAccessInclude,
};
