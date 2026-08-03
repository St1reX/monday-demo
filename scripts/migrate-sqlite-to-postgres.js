require('dotenv').config();

const fs = require('fs');
const path = require('path');
const sqlite3 = require('sqlite3').verbose();

const { prisma } = require('../src/config/prisma');
const { mapLegacyAssignee } = require('../src/modules/products/product-assignee.mapper');

const rootDir = path.resolve(__dirname, '..');
const ordersDbPath = path.join(rootDir, 'data', 'orders.db');
const sessionsDbPath = path.join(rootDir, 'data', 'sessions.db');
const productDepartments = ['progi', 'blotniki', 'ss', 'opaski'];
const shouldReset = process.argv.includes('--reset');
const batchSize = 500;
const rollLaserTabs = [
    { tabKey: 'laser-groszek', laserName: 'Laser Groszek', sortOrder: 10 },
    { tabKey: 'laser-kamionka', laserName: 'Laser Kamionka', sortOrder: 20 },
    { tabKey: 'laser-groszek-tomek', laserName: 'Laser Groszek Tomek', sortOrder: 30 },
];
const legacyRollTabMap = {
    'laser-andrzej': 'laser-kamionka',
    'groszek-laskowa': 'laser-groszek',
    'laser-tomek': 'laser-groszek-tomek',
};
const laserNameByRollTab = Object.fromEntries(
    rollLaserTabs.map((laser) => [laser.tabKey, laser.laserName]),
);

function openSqliteDatabase(filePath) {
    if (!fs.existsSync(filePath)) return null;
    return new sqlite3.Database(filePath, sqlite3.OPEN_READONLY);
}

function closeSqliteDatabase(db) {
    if (!db) return Promise.resolve();
    return new Promise((resolve, reject) => {
        db.close((error) => (error ? reject(error) : resolve()));
    });
}

function sqliteAll(db, sql, params = []) {
    return new Promise((resolve, reject) => {
        db.all(sql, params, (error, rows) => (error ? reject(error) : resolve(rows || [])));
    });
}

async function sqliteTableExists(db, table) {
    const rows = await sqliteAll(
        db,
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?",
        [table],
    );
    return rows.length > 0;
}

function asDate(value) {
    if (!value) return undefined;
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? undefined : date;
}

function asInt(value, fallback = undefined) {
    if (value === null || value === undefined || value === '') return fallback;
    const number = Number(value);
    return Number.isFinite(number) ? Math.trunc(number) : fallback;
}

function asFloat(value, fallback = undefined) {
    if (value === null || value === undefined || value === '') return fallback;
    const number = Number(value);
    return Number.isFinite(number) ? number : fallback;
}

function asRollFloat(value, fallback = undefined) {
    if (value === null || value === undefined || value === '' || value === 'Brak') return fallback;
    const number = Number(String(value).replace(',', '.'));
    return Number.isFinite(number) ? number : fallback;
}

function asString(value, fallback = undefined) {
    if (value === null || value === undefined) return fallback;
    return String(value);
}

function jsonText(value, fallback = '[]') {
    if (value === null || value === undefined || value === '') return fallback;
    return typeof value === 'string' ? value : JSON.stringify(value);
}

function asBoolean(value, fallback = false) {
    if (value === null || value === undefined || value === '') return fallback;
    if (typeof value === 'boolean') return value;
    if (typeof value === 'number') return value !== 0;
    return ['true', '1', 'yes', 'tak'].includes(String(value).trim().toLowerCase());
}

function baseStoreRow(row) {
    return {
        id: row.id,
        data: jsonText(row.data),
        version: asInt(row.version, 0),
    };
}

function tabStoreRow(row) {
    return {
        ...baseStoreRow(row),
        tab: row.tab ?? null,
    };
}

function normalizeRollTab(tabKey, roll = {}) {
    const mappedTab = legacyRollTabMap[tabKey] || tabKey;
    if (mappedTab !== 'blacha-08') return mappedTab;

    const width = asRollFloat(roll.width, 0);
    const hardness = asRollFloat(roll.hardness, 999);
    if (width >= 1100 && width <= 1400 && hardness <= 5) return 'laser-kamionka';
    if (width >= 1400 && width <= 1560 && hardness <= 5) return 'laser-groszek-tomek';
    return 'laser-groszek';
}

const tableMigrations = [
    {
        source: 'departments',
        delegate: 'department',
        sequenceTable: 'departments',
        map: (row) => ({
            id: row.id,
            slug: row.slug,
            name: row.name,
            shortcut: row.shortcut,
            active: asInt(row.active, 1),
            createdAt: asDate(row.created_at),
            updatedAt: asDate(row.updated_at),
        }),
    },
    {
        source: 'app_users',
        delegate: 'appUser',
        sequenceTable: 'app_users',
        map: (row) => ({
            id: row.id,
            username: row.username,
            passwordHash: row.password_hash,
            department: row.department,
            avatar: row.avatar,
            createdAt: asDate(row.created_at),
        }),
    },
    { source: 'orders', delegate: 'orderStore', sequenceTable: 'orders', map: tabStoreRow },
    { source: 'history', delegate: 'historyStore', sequenceTable: 'history', map: tabStoreRow },
    { source: 'summary', delegate: 'summaryStore', sequenceTable: 'summary', map: tabStoreRow },
    {
        source: 'fileInfo',
        delegate: 'fileInfo',
        sequenceTable: 'fileInfo',
        map: (row) => ({
            id: row.id,
            tab: row.tab,
            fileName: row.fileName,
        }),
    },
    { source: 'pallets', delegate: 'palletStore', sequenceTable: 'pallets', map: tabStoreRow },
    {
        source: 'cutting_pallets',
        delegate: 'cuttingPalletStore',
        sequenceTable: 'cutting_pallets',
        map: tabStoreRow,
    },
    {
        source: 'orders_list',
        delegate: 'ordersListStore',
        sequenceTable: 'orders_list',
        map: baseStoreRow,
    },
    {
        source: 'archive_orders',
        delegate: 'archiveOrdersStore',
        sequenceTable: 'archive_orders',
        map: baseStoreRow,
    },
    {
        source: 'braki_archive_orders',
        delegate: 'brakiArchiveOrdersStore',
        sequenceTable: 'braki_archive_orders',
        map: baseStoreRow,
    },
    {
        source: 'tasks',
        delegate: 'taskStore',
        sequenceTable: 'tasks',
        map: (row) => ({
            id: row.id,
            data: jsonText(row.data),
        }),
    },
    {
        source: 'app_user_settings',
        delegate: 'appUserSetting',
        sequenceTable: 'app_user_settings',
        map: (row) => ({
            id: row.id,
            userId: row.user_id,
            settingKey: row.setting_key,
            settingValue: row.setting_value,
        }),
    },
    {
        source: 'remember_me_tokens',
        delegate: 'rememberMeToken',
        sequenceTable: 'remember_me_tokens',
        map: (row) => ({
            id: row.id,
            userId: row.user_id,
            token: row.token,
            deviceInfo: row.device_info,
            createdAt: asDate(row.created_at),
            expiresAt: asDate(row.expires_at),
        }),
    },
    {
        source: 'announcements',
        delegate: 'announcement',
        sequenceTable: 'announcements',
        map: (row) => ({
            id: row.id,
            title: row.title,
            content: row.content,
            target: asString(row.target, 'all'),
            createdBy: row.created_by,
            createdAt: asDate(row.created_at),
        }),
    },
    {
        source: 'announcement_reads',
        delegate: 'announcementRead',
        map: (row) => ({
            announcementId: row.announcement_id,
            userId: row.user_id,
            readAt: asDate(row.read_at),
        }),
    },
    {
        source: 'announcement_comments',
        delegate: 'announcementComment',
        sequenceTable: 'announcement_comments',
        map: (row) => ({
            id: row.id,
            announcementId: row.announcement_id,
            userId: row.user_id,
            parentCommentId: row.parent_comment_id,
            comment: row.comment,
            createdAt: asDate(row.created_at),
        }),
    },
    {
        source: 'announcement_reactions',
        delegate: 'announcementReaction',
        map: (row) => ({
            announcementId: row.announcement_id,
            userId: row.user_id,
            reaction: row.reaction,
            createdAt: asDate(row.created_at),
        }),
    },
    {
        source: 'accounting',
        delegate: 'accountingEntry',
        sequenceTable: 'accounting',
        map: (row) => ({
            id: row.id,
            date: row.date,
            type: row.type,
            amount: asFloat(row.amount),
            fromWho: row.from_who,
            forWhat: row.for_what,
            document: row.document,
            createdAt: row.created_at,
        }),
    },
    {
        source: 'order_notifications',
        delegate: 'orderNotification',
        sequenceTable: 'order_notifications',
        map: (row) => ({
            id: row.id,
            department: row.department,
            orderId: row.order_id,
            orderType: row.order_type,
            createdAt: asDate(row.created_at),
        }),
    },
    {
        source: 'print_clients',
        delegate: 'printClient',
        sequenceTable: 'print_clients',
        map: (row) => ({
            id: row.id,
            departmentId: row.department_id,
            name: row.name,
            apiKey: row.api_key,
            active: asInt(row.active, 1),
            createdAt: asDate(row.created_at),
            updatedAt: asDate(row.updated_at),
        }),
    },
    {
        source: 'print_jobs',
        delegate: 'printJob',
        sequenceTable: 'print_jobs',
        map: (row) => ({
            id: row.id,
            departmentId: row.department_id,
            printClientId: row.print_client_id,
            claimedByClientId: row.claimed_by_client_id,
            skuCode: row.sku_code,
            productName: row.product_name,
            quantity: asInt(row.quantity, 1),
            isColor: asInt(row.is_color, 0),
            printSize: row.print_size,
            status: row.status,
            payload: row.payload_json,
            claimedAt: asDate(row.claimed_at),
            completedAt: asDate(row.completed_at),
            createdAt: asDate(row.created_at),
            updatedAt: asDate(row.updated_at),
        }),
    },
    {
        source: 'projects_categories',
        delegate: 'projectCategory',
        map: (row) => ({
            id: row.id,
            name: row.name,
            icon: row.icon,
            userId: row.user_id,
            createdAt: asDate(row.created_at),
        }),
    },
    {
        source: 'projects_tasks',
        delegate: 'projectTask',
        map: (row) => ({
            id: row.id,
            title: row.title,
            description: row.description,
            categoryId: row.category_id,
            status: row.status,
            priority: row.priority,
            isTicket: asInt(row.is_ticket, 0),
            createdBy: row.created_by,
            createdAt: asDate(row.created_at),
            updatedAt: asDate(row.updated_at),
        }),
    },
    {
        source: 'projects_assignees',
        delegate: 'projectAssignee',
        map: (row) => ({
            taskId: row.task_id,
            userId: row.user_id,
            assignedBy: row.assigned_by,
            assignedAt: asDate(row.assigned_at),
        }),
    },
    {
        source: 'projects_comments',
        delegate: 'projectComment',
        sequenceTable: 'projects_comments',
        map: (row) => ({
            id: row.id,
            taskId: row.task_id,
            userId: row.user_id,
            comment: row.comment,
            image: row.image,
            createdAt: asDate(row.created_at),
        }),
    },
    {
        source: 'projects_activity_log',
        delegate: 'projectActivityLog',
        sequenceTable: 'projects_activity_log',
        map: (row) => ({
            id: row.id,
            taskId: row.task_id,
            userId: row.user_id,
            action: row.action,
            details: row.details,
            createdAt: asDate(row.created_at),
        }),
    },
    {
        source: 'projects_task_reads',
        delegate: 'projectTaskRead',
        map: (row) => ({
            taskId: row.task_id,
            userId: row.user_id,
            lastReadAt: asDate(row.last_read_at),
        }),
    },
];

const sessionMigration = {
    source: 'sessions',
    delegate: 'session',
    map: (row) => ({
        sid: row.sid,
        expired: BigInt(row.expired),
        sess: row.sess,
    }),
};

const resetOrder = [
    'session',
    'orderItem',
    'orderPallet',
    'order',
    'product',
    'projectTaskRead',
    'projectActivityLog',
    'projectComment',
    'projectAssignee',
    'projectTask',
    'projectCategory',
    'printJob',
    'printClient',
    'orderNotification',
    'accountingEntry',
    'announcementReaction',
    'announcementComment',
    'announcementRead',
    'announcement',
    'rememberMeToken',
    'appUserSetting',
    'brakiShortage',
    'sheetRoll',
    'taskStore',
    'brakiArchiveOrdersStore',
    'archiveOrdersStore',
    'ordersListStore',
    'cuttingPalletStore',
    'palletStore',
    'fileInfo',
    'summaryStore',
    'historyStore',
    'orderStore',
    'appUser',
    'department',
];

function stripUndefined(record) {
    return Object.fromEntries(Object.entries(record).filter(([, value]) => value !== undefined));
}

function quotePgIdentifier(identifier) {
    return `"${String(identifier).replace(/"/g, '""')}"`;
}

async function collectSqliteIds(db, table, column = 'id') {
    if (!(await sqliteTableExists(db, table))) return new Set();
    const rows = await sqliteAll(db, `SELECT "${column}" AS value FROM "${table}"`);
    return new Set(
        rows.map((row) => row.value).filter((value) => value !== null && value !== undefined),
    );
}

async function createReferenceContext(db) {
    return {
        announcementIds: await collectSqliteIds(db, 'announcements'),
        appUserIds: await collectSqliteIds(db, 'app_users'),
        departmentIds: await collectSqliteIds(db, 'departments'),
        printClientIds: await collectSqliteIds(db, 'print_clients'),
        projectCategoryIds: await collectSqliteIds(db, 'projects_categories'),
        projectTaskIds: await collectSqliteIds(db, 'projects_tasks'),
    };
}

function isNullableReferenceValid(value, validValues) {
    return value === null || value === undefined || validValues.has(value);
}

function filterValidReferences(records, migration, references) {
    const before = records.length;
    let filteredRecords = records;

    if (migration.delegate === 'announcementRead') {
        filteredRecords = records.filter(
            (record) =>
                references.announcementIds.has(record.announcementId) &&
                references.appUserIds.has(record.userId),
        );
    } else if (migration.delegate === 'announcementComment') {
        filteredRecords = records.filter(
            (record) =>
                references.announcementIds.has(record.announcementId) &&
                references.appUserIds.has(record.userId),
        );
    } else if (migration.delegate === 'announcementReaction') {
        filteredRecords = records.filter(
            (record) =>
                references.announcementIds.has(record.announcementId) &&
                references.appUserIds.has(record.userId),
        );
    } else if (
        migration.delegate === 'appUserSetting' ||
        migration.delegate === 'rememberMeToken'
    ) {
        filteredRecords = records.filter((record) => references.appUserIds.has(record.userId));
    } else if (migration.delegate === 'printClient') {
        filteredRecords = records.filter((record) =>
            references.departmentIds.has(record.departmentId),
        );
    } else if (migration.delegate === 'printJob') {
        filteredRecords = records.filter(
            (record) =>
                references.departmentIds.has(record.departmentId) &&
                isNullableReferenceValid(record.printClientId, references.printClientIds) &&
                isNullableReferenceValid(record.claimedByClientId, references.printClientIds),
        );
    } else if (migration.delegate === 'projectCategory') {
        filteredRecords = records.filter((record) =>
            isNullableReferenceValid(record.userId, references.appUserIds),
        );
    } else if (migration.delegate === 'projectTask') {
        filteredRecords = records.filter(
            (record) =>
                references.appUserIds.has(record.createdBy) &&
                isNullableReferenceValid(record.categoryId, references.projectCategoryIds),
        );
    } else if (migration.delegate === 'projectAssignee') {
        filteredRecords = records.filter(
            (record) =>
                references.projectTaskIds.has(record.taskId) &&
                references.appUserIds.has(record.userId) &&
                isNullableReferenceValid(record.assignedBy, references.appUserIds),
        );
    } else if (migration.delegate === 'projectTaskRead') {
        filteredRecords = records.filter(
            (record) =>
                references.projectTaskIds.has(record.taskId) &&
                references.appUserIds.has(record.userId),
        );
    } else if (
        migration.delegate === 'projectComment' ||
        migration.delegate === 'projectActivityLog'
    ) {
        filteredRecords = records.filter(
            (record) =>
                references.projectTaskIds.has(record.taskId) &&
                references.appUserIds.has(record.userId),
        );
    }

    return {
        records: filteredRecords,
        skipped: before - filteredRecords.length,
    };
}

async function targetCount(delegateName) {
    return prisma[delegateName].count();
}

async function assertTargetsAreEmpty(migrations) {
    const occupied = [];
    for (const migration of migrations) {
        const count = await targetCount(migration.delegate);
        if (count > 0) occupied.push(`${migration.delegate}: ${count}`);
    }
    if (occupied.length) {
        throw new Error(
            `Target PostgreSQL tables are not empty. Re-run with --reset to replace them: ${occupied.join(', ')}`,
        );
    }
}

async function resetTargets() {
    for (const delegateName of resetOrder) {
        if (!prisma[delegateName]) continue;
        await prisma[delegateName].deleteMany({});
    }
}

async function assertProductTargetIsEmpty() {
    const count = await prisma.product.count();
    if (count > 0) {
        throw new Error(
            `Target PostgreSQL products table is not empty. Re-run with --reset to replace it: product: ${count}`,
        );
    }
}

async function assertSheetRollTargetIsEmpty() {
    const count = await prisma.sheetRoll.count();
    if (count > 0) {
        throw new Error(
            `Target PostgreSQL sheet rolls table is not empty. Re-run with --reset to replace it: sheetRoll: ${count}`,
        );
    }
}

async function insertBatch(delegateName, records) {
    if (!records.length) return;
    for (let index = 0; index < records.length; index += batchSize) {
        const batch = records.slice(index, index + batchSize);
        await prisma[delegateName].createMany({ data: batch });
    }
}

async function setSequence(tableName) {
    if (!tableName) return;
    const quotedTableName = quotePgIdentifier(tableName);
    await prisma.$executeRawUnsafe(
        `
        SELECT setval(
            pg_get_serial_sequence($1, 'id'),
            COALESCE((SELECT MAX(id) FROM ${quotedTableName}), 1),
            (SELECT COUNT(*) > 0 FROM ${quotedTableName})
        )
        `,
        quotedTableName,
    );
}

async function migrateSqliteTable(db, migration, references) {
    if (!(await sqliteTableExists(db, migration.source))) {
        console.log(`- ${migration.source}: skipped (missing in SQLite)`);
        return;
    }

    const rows = await sqliteAll(db, `SELECT * FROM "${migration.source}"`);
    const mappedRecords = rows.map((row) => stripUndefined(migration.map(row)));
    const { records, skipped } = filterValidReferences(mappedRecords, migration, references);
    await insertBatch(migration.delegate, records);
    await setSequence(migration.sequenceTable);
    const skippedText = skipped ? ` (${skipped} skipped: invalid references)` : '';
    console.log(`- ${migration.source} -> ${migration.delegate}: ${records.length}${skippedText}`);
}

async function ensureRollLasers() {
    for (const laser of rollLaserTabs) {
        await prisma.laser.upsert({
            where: { name: laser.laserName },
            create: {
                name: laser.laserName,
                sortOrder: laser.sortOrder,
            },
            update: {
                active: true,
                sortOrder: laser.sortOrder,
            },
        });
    }

    const lasers = await prisma.laser.findMany({
        where: { name: { in: rollLaserTabs.map((laser) => laser.laserName) } },
        select: { id: true, name: true },
    });
    return new Map(lasers.map((laser) => [laser.name, laser.id]));
}

function mapSheetRoll(tabKey, roll, index, laserIdByName) {
    const normalizedTab = normalizeRollTab(tabKey, roll);
    const laserName = roll.laserName || laserNameByRollTab[normalizedTab] || null;
    const number = asString(roll.number, '').trim();
    if (!number) return null;

    return stripUndefined({
        tabKey: normalizedTab,
        number,
        receivedDate: roll.date && roll.date !== 'Brak' ? asString(roll.date) : null,
        weight: asRollFloat(roll.weight, null),
        width: asRollFloat(roll.width, null),
        thickness: asRollFloat(roll.thickness, null),
        grade: roll.grade && roll.grade !== 'Brak' ? asString(roll.grade) : null,
        hardness: asRollFloat(roll.hardness, null),
        status: roll.status && roll.status !== 'Brak' ? asString(roll.status) : null,
        installDate: roll.installDate && roll.installDate !== 'Brak' ? asString(roll.installDate) : null,
        machine: roll.machine && roll.machine !== 'Brak' ? asString(roll.machine) : null,
        installedAt: asDate(roll.installedTimestamp),
        partialInstall: asBoolean(roll.partialInstall, false),
        originalWeightBeforePartial: asRollFloat(roll.originalWeightBeforePartial, null),
        laserId: laserName ? laserIdByName.get(laserName) || null : null,
        sortOrder: index,
        payload: roll,
    });
}

async function migrateSheetRolls(db) {
    if (!(await sqliteTableExists(db, 'rolls'))) {
        console.log('- rolls -> sheetRoll: skipped (missing in SQLite)');
        return;
    }

    const rows = await sqliteAll(db, 'SELECT * FROM "rolls" ORDER BY "id" LIMIT 1');
    const row = rows[0];
    if (!row?.data) {
        console.log('- rolls -> sheetRoll: skipped (empty)');
        return;
    }

    const legacyData = JSON.parse(jsonText(row.data, '{}'));
    const laserIdByName = await ensureRollLasers();
    const records = Object.entries(legacyData).flatMap(([tabKey, rolls]) => {
        if (!Array.isArray(rolls)) return [];
        return rolls
            .map((roll, index) => mapSheetRoll(tabKey, roll, index, laserIdByName))
            .filter(Boolean);
    });

    await insertBatch('sheetRoll', records);
    await setSequence('sheet_rolls');
    console.log(`- rolls -> sheetRoll: ${records.length}`);
}

async function migrateProducts() {
    const departments = await prisma.department.findMany({
        select: { id: true, slug: true },
    });
    const departmentIdBySlug = new Map(
        departments.map((department) => [department.slug, department.id]),
    );
    const records = [];
    const seenProductKeys = new Set();
    const duplicateProducts = [];
    const appUsers = await prisma.appUser.findMany({
        select: { id: true, username: true },
    });
    const appUserIdByUsername = new Map(appUsers.map((user) => [user.username, user.id]));

    for (const department of productDepartments) {
        const departmentId = departmentIdBySlug.get(department);
        if (!departmentId) {
            console.log(`- products/${department}: skipped (missing department in PostgreSQL)`);
            continue;
        }

        const filePath = path.join(rootDir, 'public', 'dzialy', department, 'baza_sku.json');
        if (!fs.existsSync(filePath)) {
            console.log(`- products/${department}: skipped (missing file)`);
            continue;
        }

        const items = JSON.parse(fs.readFileSync(filePath, 'utf8'));
        if (!Array.isArray(items) || items.length === 0) {
            console.log(`- products/${department}: skipped (empty catalog)`);
            continue;
        }

        for (const item of items) {
            const skuCode = asString(item.SKU || item.Kod, '').trim();
            if (!skuCode) continue;
            const uniqueKey = skuCode.toUpperCase();
            if (seenProductKeys.has(uniqueKey)) {
                duplicateProducts.push({ department, skuCode });
                continue;
            }
            seenProductKeys.add(uniqueKey);

            const assignedToUsername = mapLegacyAssignee(item.assignedTo || item.Laser);
            const assignedToId = assignedToUsername ? appUserIdByUsername.get(assignedToUsername) : null;
            if (assignedToUsername && !assignedToId) {
                throw new Error(`App user not found for product assignee: ${assignedToUsername}`);
            }

            records.push(
                stripUndefined({
                    departmentId,
                    skuCode,
                    model: asString(item.Model || item.Nazwa, ''),
                    dimension: asString(item['szt.'], null),
                    weightKg: asFloat(item.Waga ?? item.WagaKG, null),
                    assignedToId,
                    isSs: asBoolean(item.ss, false),
                    manufacturing: item.Wytwarzanie || undefined,
                    sourceDetails: item,
                }),
            );
        }
    }

    await insertBatch('product', records);
    await setSequence('products');
    const duplicateText = duplicateProducts.length
        ? ` (${duplicateProducts.length} skipped: duplicate SKU, examples: ${duplicateProducts
              .slice(0, 10)
              .map((item) => `${item.department}/${item.skuCode}`)
              .join(', ')})`
        : '';
    console.log(`- baza_sku.json -> product: ${records.length}${duplicateText}`);
}

async function main() {
    const ordersDb = openSqliteDatabase(ordersDbPath);
    const sessionsDb = openSqliteDatabase(sessionsDbPath);

    try {
        if (!ordersDb) throw new Error(`Missing SQLite database: ${ordersDbPath}`);

        const migrations = [...tableMigrations];
        if (sessionsDb) migrations.push(sessionMigration);

        if (shouldReset) {
            console.log('Resetting PostgreSQL target tables...');
            await resetTargets();
        } else {
            await assertTargetsAreEmpty(migrations);
            await assertProductTargetIsEmpty();
            await assertSheetRollTargetIsEmpty();
        }

        console.log(`Migrating ${ordersDbPath}`);
        const references = await createReferenceContext(ordersDb);
        for (const migration of tableMigrations) {
            await migrateSqliteTable(ordersDb, migration, references);
        }

        await migrateSheetRolls(ordersDb);
        await migrateProducts();

        if (sessionsDb) {
            console.log(`Migrating ${sessionsDbPath}`);
            await migrateSqliteTable(sessionsDb, sessionMigration, {});
        } else {
            console.log(`Skipping sessions migration; file not found: ${sessionsDbPath}`);
        }

        console.log('SQLite -> PostgreSQL migration finished.');
    } finally {
        await closeSqliteDatabase(ordersDb);
        await closeSqliteDatabase(sessionsDb);
        await prisma.$disconnect();
    }
}

main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
});
