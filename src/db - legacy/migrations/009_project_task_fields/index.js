async function run({ db, helpers }) {
    await helpers.addColumnIfMissing(db, 'projects_tasks', 'is_ticket', 'INTEGER DEFAULT 0');
    await helpers.addColumnIfMissing(db, 'projects_comments', 'image', 'TEXT');
}

module.exports = { run };
