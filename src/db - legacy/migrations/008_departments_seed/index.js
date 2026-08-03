async function run({ db, helpers }) {
    await helpers.run(
        db,
        `
        INSERT OR IGNORE INTO departments (slug, name, active, created_at, updated_at)
        VALUES
            ('progi', 'Progi', 1, datetime('now'), datetime('now')),
            ('blotniki', 'Blotniki', 1, datetime('now'), datetime('now')),
            ('opaski', 'Opaski', 1, datetime('now'), datetime('now')),
            ('ss', 'SS', 1, datetime('now'), datetime('now'))
        `,
    );

    await helpers.run(
        db,
        `
        INSERT OR IGNORE INTO print_clients (department_id, name, api_key, active, created_at, updated_at)
        SELECT d.id, d.name || ' druk', 'print_' || lower(hex(randomblob(18))), 1, datetime('now'), datetime('now')
        FROM departments d
        WHERE slug IN ('progi', 'blotniki', 'opaski', 'ss')
            AND NOT EXISTS (
                SELECT 1 FROM print_clients c WHERE c.department_id = d.id
            )
        `,
    );

    await helpers.run(
        db,
        `
        CREATE INDEX IF NOT EXISTS idx_print_jobs_client_status
        ON print_jobs(claimed_by_client_id, status, created_at)
        `,
    );

    await helpers.run(
        db,
        `
        CREATE INDEX IF NOT EXISTS idx_print_jobs_department_status
        ON print_jobs(department_id, status, created_at)
        `,
    );
}

module.exports = { run };
