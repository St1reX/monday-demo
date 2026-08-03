const { prisma } = require('../config/prisma');

function normalizeParams(params) {
    if (typeof params === 'function' || params === undefined) return [];
    return Array.isArray(params) ? params : [params];
}

function normalizeCallback(params, callback) {
    if (typeof params === 'function') return params;
    return typeof callback === 'function' ? callback : null;
}

function isPragma(sql) {
    return /^\s*PRAGMA\b/i.test(sql);
}

function transformPlaceholders(sql) {
    let index = 0;
    return sql.replace(/\?/g, () => `$${++index}`);
}

function transformSql(sql) {
    return transformPlaceholders(
        sql
            .replace(/\bINSERT\s+OR\s+IGNORE\s+INTO\b/gi, 'INSERT INTO')
            .replace(/\bBEGIN\s+IMMEDIATE\b/gi, 'BEGIN')
            .replace(/\browid\s+as\s+_rowid\b/gi, 'id as _rowid')
            .replace(/\browid\b/gi, 'id')
            .replace(/datetime\('now',\s*'-([0-9]+)\s+days'\)/gi, "(CURRENT_TIMESTAMP - INTERVAL '$1 days')")
            .replace(/datetime\('now'\)/gi, 'CURRENT_TIMESTAMP')
            .replace(/datetime\(\?\)/gi, '?::timestamp'),
    );
}

function addDoNothingForInsertIgnore(originalSql, transformedSql) {
    if (!/^\s*INSERT\s+OR\s+IGNORE\s+INTO\b/i.test(originalSql)) return transformedSql;
    if (/\bON\s+CONFLICT\b/i.test(transformedSql)) return transformedSql;
    return `${transformedSql} ON CONFLICT DO NOTHING`;
}

function extractInsertTable(sql) {
    const match = sql.match(/^\s*INSERT(?:\s+OR\s+IGNORE)?\s+INTO\s+"?([A-Za-z0-9_]+)"?/i);
    return match ? match[1] : null;
}

async function getLastInsertedId(table) {
    if (!table) return undefined;
    try {
        const rows = await prisma.$queryRawUnsafe(
            "SELECT currval(pg_get_serial_sequence($1, 'id')) AS id",
            table,
        );
        return rows?.[0]?.id === undefined ? undefined : Number(rows[0].id);
    } catch (error) {
        return undefined;
    }
}

async function tableExists(table) {
    const rows = await prisma.$queryRawUnsafe(
        `
        SELECT table_name AS name
        FROM information_schema.tables
        WHERE table_schema = 'public' AND table_name = $1
        LIMIT 1
        `,
        table,
    );
    return rows[0] || null;
}

async function tableInfo(table) {
    return prisma.$queryRawUnsafe(
        `
        SELECT
            ordinal_position - 1 AS cid,
            column_name AS name,
            data_type AS type,
            CASE WHEN is_nullable = 'NO' THEN 1 ELSE 0 END AS "notnull",
            column_default AS dflt_value,
            0 AS pk
        FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = $1
        ORDER BY ordinal_position
        `,
        table,
    );
}

function createPreparedStatement(db, sql) {
    return {
        run(...args) {
            const callback = typeof args[args.length - 1] === 'function' ? args.pop() : null;
            const params = args.length === 1 && Array.isArray(args[0]) ? args[0] : args;
            db.run(sql, params, callback);
        },
        finalize(callback) {
            if (typeof callback === 'function') callback(null);
        },
    };
}

function createDatabaseConnection() {
    const db = {
        isPrismaAdapter: true,
        prisma,
        serialize(callback) {
            if (typeof callback === 'function') callback();
        },
        wait(callback) {
            if (typeof callback === 'function') callback(null);
        },
        prepare(sql) {
            return createPreparedStatement(db, sql);
        },
        async all(sql, params, callback) {
            const cb = normalizeCallback(params, callback);
            const values = normalizeParams(params);
            try {
                if (isPragma(sql)) {
                    const pragmaMatch = sql.match(/PRAGMA\s+table_info\(([^)]+)\)/i);
                    const rows = pragmaMatch ? await tableInfo(pragmaMatch[1].replace(/["'`]/g, '')) : [];
                    if (cb) return cb(null, rows);
                    return rows;
                }

                const rows = await prisma.$queryRawUnsafe(transformSql(sql), ...values);
                if (cb) return cb(null, rows);
                return rows;
            } catch (error) {
                if (cb) return cb(error);
                throw error;
            }
        },
        async get(sql, params, callback) {
            const cb = normalizeCallback(params, callback);
            const values = normalizeParams(params);
            try {
                if (/sqlite_master/i.test(sql)) {
                    const row = await tableExists(values[0]);
                    if (cb) return cb(null, row);
                    return row;
                }

                const rows = await prisma.$queryRawUnsafe(transformSql(sql), ...values);
                const row = rows[0] || null;
                if (cb) return cb(null, row);
                return row;
            } catch (error) {
                if (cb) return cb(error);
                throw error;
            }
        },
        async run(sql, params, callback) {
            const cb = normalizeCallback(params, callback);
            const values = normalizeParams(params);
            const context = { changes: 0, lastID: undefined };

            try {
                if (isPragma(sql)) {
                    if (cb) return cb.call(context, null);
                    return context;
                }

                const normalizedSql = addDoNothingForInsertIgnore(sql, transformSql(sql));
                context.changes = await prisma.$executeRawUnsafe(normalizedSql, ...values);
                if (/^\s*INSERT\b/i.test(sql)) {
                    context.lastID = await getLastInsertedId(extractInsertTable(sql));
                }

                if (cb) return cb.call(context, null);
                return context;
            } catch (error) {
                if (cb) return cb.call(context, error);
                throw error;
            }
        },
        close(callback) {
            prisma.$disconnect()
                .then(() => {
                    if (typeof callback === 'function') callback(null);
                })
                .catch((error) => {
                    if (typeof callback === 'function') callback(error);
                });
        },
    };

    return db;
}

module.exports = createDatabaseConnection;
