async function run({ db, helpers }) {
    await helpers.addColumnIfMissing(db, 'announcements', 'target', "TEXT DEFAULT 'all'");
}

module.exports = { run };
