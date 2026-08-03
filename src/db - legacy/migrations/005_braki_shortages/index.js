async function run({ db, helpers }) {
    const legacyProductCodeColumn = ['bo', 'mCode'].join('');

    await helpers.renameColumnIfExists(
        db,
        'braki_shortages_progi',
        legacyProductCodeColumn,
        'skuCode',
    );
    await helpers.renameColumnIfExists(
        db,
        'braki_shortages',
        legacyProductCodeColumn,
        'skuCode',
    );

    await helpers.run(
        db,
        `
        INSERT OR IGNORE INTO braki_shortages (
            department, shortageId, skuCode, model, quantity, reason, source, orderId, timestamp, status
        )
        SELECT
            NULL,
            COALESCE(orderId, CAST(id AS TEXT)),
            COALESCE(skuCode, ''),
            COALESCE(model, ''),
            COALESCE(quantity, 1),
            reason,
            source,
            orderId,
            timestamp,
            COALESCE(status, 'active')
        FROM braki_shortages_progi
        `,
    );
}

module.exports = { run };
