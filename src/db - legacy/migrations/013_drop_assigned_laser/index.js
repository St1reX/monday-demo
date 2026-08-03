async function run({ db, helpers }) {
    if (!(await helpers.columnExists(db, 'app_users', 'assigned_laser'))) return;
    await helpers.run(db, 'ALTER TABLE app_users DROP COLUMN assigned_laser');
}

module.exports = { run };
