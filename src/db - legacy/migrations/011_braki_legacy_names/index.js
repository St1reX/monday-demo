const legacyRoot = ['alle', 'gro'].join('');
const targetRoot = 'braki';

function legacyName(suffix = '') {
    return `${legacyRoot}${suffix}`;
}

function targetName(suffix = '') {
    return `${targetRoot}${suffix}`;
}

const replacements = [
    [legacyRoot.toUpperCase(), targetRoot.toUpperCase()],
    [legacyRoot[0].toUpperCase() + legacyRoot.slice(1), 'Braki'],
    [legacyRoot, targetRoot],
];

function replaceText(value) {
    return replacements.reduce((text, [from, to]) => text.split(from).join(to), value);
}

function quoteIdentifier(name) {
    return `"${String(name).replace(/"/g, '""')}"`;
}

function replacementSourceForColumn(targetColumn, sourceColumns) {
    if (sourceColumns.has(targetColumn)) return targetColumn;

    const legacyProductCodeColumn = ['bo', 'mCode'].join('');
    if (targetColumn === 'skuCode' && sourceColumns.has(legacyProductCodeColumn)) {
        return legacyProductCodeColumn;
    }

    return null;
}

async function copyLegacyRows(db, helpers, fromTable, toTable) {
    const sourceColumns = await helpers.tableInfo(db, fromTable);
    const targetColumns = await helpers.tableInfo(db, toTable);
    const sourceColumnNames = new Set(sourceColumns.map((column) => column.name));
    const columnPairs = targetColumns
        .filter((targetColumn) => targetColumn.name !== 'id')
        .map((targetColumn) => ({
            target: targetColumn.name,
            source: replacementSourceForColumn(targetColumn.name, sourceColumnNames),
        }))
        .filter((pair) => pair.source);

    if (!columnPairs.length) return;

    await helpers.run(
        db,
        `
        INSERT OR IGNORE INTO ${quoteIdentifier(toTable)}
            (${columnPairs.map((pair) => quoteIdentifier(pair.target)).join(', ')})
        SELECT ${columnPairs.map((pair) => quoteIdentifier(pair.source)).join(', ')}
        FROM ${quoteIdentifier(fromTable)}
        `,
    );
}

async function migrateLegacyTable(db, helpers, fromTable, toTable) {
    const hasFrom = await helpers.tableExists(db, fromTable);
    const hasTo = await helpers.tableExists(db, toTable);
    if (!hasFrom) return;

    if (!hasTo) {
        await helpers.run(db, `ALTER TABLE ${quoteIdentifier(fromTable)} RENAME TO ${quoteIdentifier(toTable)}`);
        return;
    }

    await copyLegacyRows(db, helpers, fromTable, toTable);
    await helpers.run(db, `DROP TABLE ${quoteIdentifier(fromTable)}`);
}

async function migrateTextColumns(db, helpers, table) {
    const columns = await helpers.tableInfo(db, table);
    const textColumns = columns
        .filter((column) => /TEXT|JSON|VARCHAR|CHAR/i.test(column.type || ''))
        .map((column) => column.name);
    if (!textColumns.length) return;

    const rows = await helpers.all(
        db,
        `SELECT rowid, ${textColumns.map((column) => `"${column}"`).join(', ')} FROM "${table}"`,
    );

    for (const row of rows) {
        const updates = [];
        const params = [];

        for (const column of textColumns) {
            const value = row[column];
            if (typeof value !== 'string' || !replacements.some(([from]) => value.includes(from))) continue;

            const nextValue = replaceText(value);
            if (nextValue !== value) {
                updates.push(`"${column}" = ?`);
                params.push(nextValue);
            }
        }

        if (updates.length) {
            params.push(row.rowid);
            await helpers.run(db, `UPDATE "${table}" SET ${updates.join(', ')} WHERE rowid = ?`, params);
        }
    }
}

async function run({ db, helpers }) {
    await migrateLegacyTable(db, helpers, legacyName('_archive_orders'), targetName('_archive_orders'));
    await migrateLegacyTable(db, helpers, legacyName('_stats'), targetName('_stats'));
    await migrateLegacyTable(db, helpers, legacyName('_shortages'), targetName('_shortages'));
    await migrateLegacyTable(
        db,
        helpers,
        legacyName('_shortages_progi'),
        targetName('_shortages_progi'),
    );

    const tables = await helpers.all(
        db,
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'",
    );
    for (const table of tables) {
        if (table.name === 'schema_migrations') continue;
        await migrateTextColumns(db, helpers, table.name);
    }
}

module.exports = { run };
