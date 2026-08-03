async function run({ db, helpers }) {
    const columns = await helpers.tableInfo(db, 'print_clients');
    const columnNames = new Set(columns.map((entry) => entry.name));
    const expected = ['id', 'department_id', 'name', 'api_key', 'active', 'created_at', 'updated_at'];
    if (expected.every((column) => columnNames.has(column))) return;

    const selectExpression = {
        id: columnNames.has('id') ? 'id' : 'NULL',
        department_id: columnNames.has('department_id') ? 'department_id' : '1',
        name: columnNames.has('name') ? 'name' : "'Print client'",
        api_key: columnNames.has('api_key') ? 'api_key' : "'print_' || lower(hex(randomblob(18)))",
        active: columnNames.has('active') ? 'active' : '1',
        created_at: columnNames.has('created_at') ? 'created_at' : "datetime('now')",
        updated_at: columnNames.has('updated_at') ? 'updated_at' : "datetime('now')",
    };

    await helpers.run(db, 'DROP TABLE IF EXISTS print_clients_migration_new');
    await helpers.run(
        db,
        `
        CREATE TABLE print_clients_migration_new (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            department_id INTEGER NOT NULL,
            name TEXT NOT NULL,
            api_key TEXT UNIQUE NOT NULL,
            active INTEGER DEFAULT 1,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY(department_id) REFERENCES departments(id)
        )
        `,
    );

    await helpers.run(
        db,
        `
        INSERT OR IGNORE INTO print_clients_migration_new
            (id, department_id, name, api_key, active, created_at, updated_at)
        SELECT
            ${selectExpression.id},
            ${selectExpression.department_id},
            ${selectExpression.name},
            ${selectExpression.api_key},
            ${selectExpression.active},
            ${selectExpression.created_at},
            ${selectExpression.updated_at}
        FROM print_clients
        `,
    );

    await helpers.run(db, 'DROP TABLE print_clients');
    await helpers.run(db, 'ALTER TABLE print_clients_migration_new RENAME TO print_clients');
}

module.exports = { run };
