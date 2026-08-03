const fs = require('fs');
const path = require('path');

function run(db, sql, params = []) {
    return new Promise((resolve, reject) => {
        db.run(sql, params, function (error) {
            if (error) reject(error);
            else resolve(this);
        });
    });
}

function get(db, sql, params = []) {
    return new Promise((resolve, reject) => {
        db.get(sql, params, (error, row) => {
            if (error) reject(error);
            else resolve(row);
        });
    });
}

function all(db, sql, params = []) {
    return new Promise((resolve, reject) => {
        db.all(sql, params, (error, rows) => {
            if (error) reject(error);
            else resolve(rows);
        });
    });
}

async function tableInfo(db, table) {
    return all(db, `PRAGMA table_info(${table})`);
}

async function tableExists(db, table) {
    const row = await get(
        db,
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?",
        [table],
    );
    return Boolean(row);
}

async function columnExists(db, table, column) {
    const columns = await tableInfo(db, table);
    return columns.some((entry) => entry.name === column);
}

async function addColumnIfMissing(db, table, column, definition) {
    if (await columnExists(db, table, column)) return;
    await run(db, `ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
}

async function renameColumnIfExists(db, table, fromColumn, toColumn) {
    const columns = await tableInfo(db, table);
    const hasFrom = columns.some((entry) => entry.name === fromColumn);
    const hasTo = columns.some((entry) => entry.name === toColumn);
    if (!hasFrom || hasTo) return;
    await run(db, `ALTER TABLE ${table} RENAME COLUMN ${fromColumn} TO ${toColumn}`);
}

async function runDatabaseMigrations({ db, bcrypt }) {
    await run(
        db,
        `
        CREATE TABLE IF NOT EXISTS schema_migrations (
            name TEXT PRIMARY KEY,
            applied_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
        `,
    );

    const migrationsDir = __dirname;
    const migrations = fs
        .readdirSync(migrationsDir, { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => entry.name)
        .sort();
    const legacyRoot = ['alle', 'gro'].join('');
    const migrationAliases = {
        '005_braki_shortages': [`005_${legacyRoot}_shortages`],
    };

    const helpers = {
        addColumnIfMissing,
        all,
        columnExists,
        get,
        renameColumnIfExists,
        run,
        tableExists,
        tableInfo,
    };

    for (const name of migrations) {
        const migrationNames = [name, ...(migrationAliases[name] || [])];
        const placeholders = migrationNames.map(() => '?').join(', ');
        const applied = await get(
            db,
            `SELECT name FROM schema_migrations WHERE name IN (${placeholders}) LIMIT 1`,
            migrationNames,
        );
        if (applied) continue;

        const migration = require(path.join(migrationsDir, name));
        await migration.run({ db, bcrypt, helpers });
        await run(db, 'INSERT INTO schema_migrations (name) VALUES (?)', [name]);
    }
}

module.exports = runDatabaseMigrations;
