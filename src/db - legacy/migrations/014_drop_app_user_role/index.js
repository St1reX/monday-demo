async function run({ db, helpers }) {
    if (!(await helpers.columnExists(db, 'app_users', 'role'))) return;
    await helpers.run(db, 'ALTER TABLE app_users DROP COLUMN role');
}

module.exports = { run };
