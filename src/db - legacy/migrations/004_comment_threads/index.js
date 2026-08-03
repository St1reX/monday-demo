async function run({ db, helpers }) {
    await helpers.addColumnIfMissing(db, 'announcement_comments', 'parent_comment_id', 'INTEGER');
}

module.exports = { run };
