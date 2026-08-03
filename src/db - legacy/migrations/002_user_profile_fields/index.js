async function run({ db, helpers }) {
    await helpers.addColumnIfMissing(db, 'app_users', 'avatar', 'TEXT');
}

module.exports = { run };
