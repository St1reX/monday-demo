async function run({ db, helpers }) {
    const legacyProductCodeColumn = ['bo', 'm_code'].join('');

    await helpers.renameColumnIfExists(db, 'print_jobs', legacyProductCodeColumn, 'sku_code');
    await helpers.renameColumnIfExists(db, 'print_jobs', 'api_client_id', 'print_client_id');
    await helpers.renameColumnIfExists(db, 'print_jobs', 'client_id', 'print_client_id');
    await helpers.addColumnIfMissing(db, 'print_jobs', 'claimed_by_client_id', 'INTEGER');
    await helpers.addColumnIfMissing(db, 'print_jobs', 'is_color', 'INTEGER DEFAULT 0');
    await helpers.addColumnIfMissing(db, 'print_jobs', 'print_size', "TEXT DEFAULT 'medium'");

    await helpers.run(
        db,
        `
        UPDATE print_jobs
        SET claimed_by_client_id = print_client_id
        WHERE claimed_by_client_id IS NULL AND status IN ('claimed', 'completed', 'failed')
        `,
    );
}

module.exports = { run };
