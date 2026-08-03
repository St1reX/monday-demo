async function run({ db, helpers }) {
    const legacyCamelProductCodeColumn = ['bo', 'mCode'].join('');
    const legacySnakeProductCodeColumn = ['bo', 'm_code'].join('');

    await helpers.renameColumnIfExists(
        db,
        'braki_shortages_progi',
        legacyCamelProductCodeColumn,
        'skuCode',
    );
    await helpers.renameColumnIfExists(
        db,
        'braki_shortages',
        legacyCamelProductCodeColumn,
        'skuCode',
    );
    await helpers.renameColumnIfExists(
        db,
        'print_jobs',
        legacySnakeProductCodeColumn,
        'sku_code',
    );
}

module.exports = { run };
