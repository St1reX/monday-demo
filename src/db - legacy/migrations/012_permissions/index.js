const {
    BASELINE_DEPARTMENT_ACCESS,
    BASELINE_MODULE_ACCESS,
    DEFAULT_APP_MODULES,
    GLOBAL_SCOPE,
    departmentScopeKey,
    isSuperAccessUsername,
} = require('../../../modules/permissions/access.constants');

async function insertModules(db, helpers) {
    const activeModuleSlugs = DEFAULT_APP_MODULES.map((module) => module.slug);
    const placeholders = activeModuleSlugs.map(() => '?').join(', ');

    await helpers.run(
        db,
        `UPDATE app_modules SET active = 0 WHERE slug NOT IN (${placeholders})`,
        activeModuleSlugs,
    );

    for (const module of DEFAULT_APP_MODULES) {
        await helpers.run(
            db,
            `
            INSERT OR IGNORE INTO app_modules
                (slug, name, description, active, sort_order, created_at, updated_at)
            VALUES (?, ?, ?, 1, ?, datetime('now'), datetime('now'))
            `,
            [module.slug, module.name, module.description, module.sortOrder],
        );

        await helpers.run(
            db,
            `
            UPDATE app_modules
            SET name = ?, description = ?, active = 1, sort_order = ?, updated_at = datetime('now')
            WHERE slug = ?
            `,
            [module.name, module.description, module.sortOrder, module.slug],
        );
    }
}

async function getModuleMap(db, helpers) {
    const rows = await helpers.all(db, 'SELECT id, slug FROM app_modules WHERE active = 1');
    return new Map(rows.map((row) => [row.slug, row.id]));
}

async function getDepartmentMap(db, helpers) {
    const rows = await helpers.all(db, 'SELECT id, slug FROM departments');
    return new Map(rows.map((row) => [row.slug, row.id]));
}

async function seedUserAccess(db, helpers) {
    const users = await helpers.all(db, 'SELECT id, username, department FROM app_users');
    const departments = await getDepartmentMap(db, helpers);
    const modules = await getModuleMap(db, helpers);
    const allDepartmentSlugs = [...departments.keys()];

    for (const user of users) {
        if (isSuperAccessUsername(user.username)) {
            await grantFullAccess(db, helpers, user, departments, modules);
            continue;
        }

        await grantBaselineAccess(db, helpers, user, departments, modules);
    }
}

async function grantBaselineAccess(db, helpers, user, departments, modules) {
    await helpers.run(db, 'DELETE FROM user_module_access WHERE user_id = ?', [user.id]);
    await helpers.run(db, 'DELETE FROM user_department_access WHERE user_id = ?', [user.id]);

    await helpers.run(db, "UPDATE app_users SET department = 'progi' WHERE id = ?", [user.id]);

    for (const access of BASELINE_DEPARTMENT_ACCESS) {
        const departmentId = departments.get(access.departmentSlug);
        if (!departmentId) continue;

        await helpers.run(
            db,
            `
            INSERT OR IGNORE INTO user_department_access
                (user_id, department_id, access_level, created_at, updated_at)
            VALUES (?, ?, ?, datetime('now'), datetime('now'))
            `,
            [user.id, departmentId, access.accessLevel],
        );
        await helpers.run(
            db,
            `
            UPDATE user_department_access
            SET access_level = ?, updated_at = datetime('now')
            WHERE user_id = ? AND department_id = ?
            `,
            [access.accessLevel, user.id, departmentId],
        );
    }

    for (const access of BASELINE_MODULE_ACCESS) {
        const moduleId = modules.get(access.moduleSlug);
        if (!moduleId) continue;

        const departmentId = access.departmentSlug ? departments.get(access.departmentSlug) : null;
        const scopeKey = departmentId ? departmentScopeKey(access.departmentSlug) : GLOBAL_SCOPE;

        await helpers.run(
            db,
            `
            INSERT OR IGNORE INTO user_module_access
                (user_id, module_id, department_id, scope_key, access_level, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, datetime('now'), datetime('now'))
            `,
            [user.id, moduleId, departmentId, scopeKey, access.accessLevel],
        );
        await helpers.run(
            db,
            `
            UPDATE user_module_access
            SET department_id = ?,
                access_level = ?,
                updated_at = datetime('now')
            WHERE user_id = ? AND module_id = ? AND scope_key = ?
            `,
            [departmentId, access.accessLevel, user.id, moduleId, scopeKey],
        );
    }
}

async function grantFullAccess(db, helpers, user, departments, modules) {
    await helpers.run(
        db,
        "UPDATE app_users SET department = 'all' WHERE id = ?",
        [user.id],
    );

    for (const [departmentSlug, departmentId] of departments.entries()) {
        await helpers.run(
            db,
            `
            INSERT OR IGNORE INTO user_department_access
                (user_id, department_id, access_level, created_at, updated_at)
            VALUES (?, ?, 'manage', datetime('now'), datetime('now'))
            `,
            [user.id, departmentId],
        );
        await helpers.run(
            db,
            `
            UPDATE user_department_access
            SET access_level = 'manage', updated_at = datetime('now')
            WHERE user_id = ? AND department_id = ?
            `,
            [user.id, departmentId],
        );

        for (const [moduleSlug, moduleId] of modules.entries()) {
            await helpers.run(
                db,
                `
                INSERT OR IGNORE INTO user_module_access
                    (user_id, module_id, department_id, scope_key, access_level, created_at, updated_at)
                VALUES (?, ?, ?, ?, 'manage', datetime('now'), datetime('now'))
                `,
                [user.id, moduleId, departmentId, departmentScopeKey(departmentSlug)],
            );
            await helpers.run(
                db,
                `
                UPDATE user_module_access
                SET department_id = ?,
                    access_level = 'manage',
                    updated_at = datetime('now')
                WHERE user_id = ? AND module_id = ? AND scope_key = ?
                `,
                [departmentId, user.id, moduleId, departmentScopeKey(departmentSlug)],
            );
        }
    }

    for (const moduleId of modules.values()) {
        await helpers.run(
            db,
            `
            INSERT OR IGNORE INTO user_module_access
                (user_id, module_id, department_id, scope_key, access_level, created_at, updated_at)
            VALUES (?, ?, NULL, ?, 'manage', datetime('now'), datetime('now'))
            `,
            [user.id, moduleId, GLOBAL_SCOPE],
        );
        await helpers.run(
            db,
            `
            UPDATE user_module_access
            SET department_id = NULL,
                access_level = 'manage',
                updated_at = datetime('now')
            WHERE user_id = ? AND module_id = ? AND scope_key = ?
            `,
            [user.id, moduleId, GLOBAL_SCOPE],
        );
    }
}

async function run({ db, helpers }) {
    await helpers.run(
        db,
        `
        CREATE TABLE IF NOT EXISTS app_modules (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            slug TEXT UNIQUE NOT NULL,
            name TEXT NOT NULL,
            description TEXT,
            active INTEGER DEFAULT 1,
            sort_order INTEGER DEFAULT 0,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
        `,
    );

    await helpers.run(
        db,
        `
        CREATE TABLE IF NOT EXISTS user_department_access (
            user_id INTEGER NOT NULL,
            department_id INTEGER NOT NULL,
            access_level TEXT DEFAULT 'read',
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY(user_id, department_id),
            FOREIGN KEY(user_id) REFERENCES app_users(id) ON DELETE CASCADE,
            FOREIGN KEY(department_id) REFERENCES departments(id) ON DELETE CASCADE
        )
        `,
    );

    await helpers.run(
        db,
        `
        CREATE TABLE IF NOT EXISTS user_module_access (
            user_id INTEGER NOT NULL,
            module_id INTEGER NOT NULL,
            department_id INTEGER,
            scope_key TEXT NOT NULL DEFAULT 'global',
            access_level TEXT DEFAULT 'read',
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY(user_id, module_id, scope_key),
            FOREIGN KEY(user_id) REFERENCES app_users(id) ON DELETE CASCADE,
            FOREIGN KEY(module_id) REFERENCES app_modules(id) ON DELETE CASCADE,
            FOREIGN KEY(department_id) REFERENCES departments(id) ON DELETE CASCADE
        )
        `,
    );

    await helpers.run(
        db,
        'CREATE INDEX IF NOT EXISTS idx_user_department_access_department ON user_department_access(department_id)',
    );
    await helpers.run(
        db,
        'CREATE INDEX IF NOT EXISTS idx_user_module_access_module ON user_module_access(module_id)',
    );
    await helpers.run(
        db,
        'CREATE INDEX IF NOT EXISTS idx_user_module_access_department ON user_module_access(department_id)',
    );

    await insertModules(db, helpers);
    await seedUserAccess(db, helpers);
}

module.exports = { run };
