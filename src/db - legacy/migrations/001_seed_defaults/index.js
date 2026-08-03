async function run({ db, bcrypt, helpers }) {
    const { get, run: runSql } = helpers;

    const archiveRow = await get(db, 'SELECT id FROM braki_archive_orders LIMIT 1');
    if (!archiveRow) {
        await runSql(db, 'INSERT INTO braki_archive_orders (data) VALUES (?)', [
            JSON.stringify([]),
        ]);
    }

    const existingAdmin = await get(db, 'SELECT id FROM app_users WHERE username = ?', ['admin']);
    if (!existingAdmin) {
        await runSql(
            db,
            'INSERT INTO app_users (username, password_hash, department) VALUES (?, ?, ?)',
            ['admin', bcrypt.hashSync('admin123', 10), 'all'],
        );
    }
}

module.exports = { run };
