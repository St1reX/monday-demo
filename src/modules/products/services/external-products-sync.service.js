const mysql = require('mysql2/promise');
const { normalizeHtmlText } = require('../../../shared/text/html-entities');

const DEFAULT_SYNC_HOUR = 2;
const WEIGHT_PARAM_ID = 2;
const SOURCE_NAME = 'external_mysql_products';
const PRODUCT_PHOTO_BASE_URL = 'https://www.bolma.pl/img/thumbs/w249h233q100/';

function normalizeString(value) {
    if (value === null || value === undefined) return null;
    const normalized = String(value).trim();
    return normalized.length ? normalized : null;
}

function normalizeSku(value) {
    return normalizeString(value);
}

function normalizeDepartmentCode(value) {
    return normalizeString(value)?.toUpperCase() || null;
}

function normalizeNumber(value) {
    if (value === null || value === undefined || value === '') return null;
    const normalized = Number(String(value).replace(',', '.').trim());
    return Number.isFinite(normalized) ? normalized : null;
}

function normalizeInteger(value, fallback) {
    const normalized = Number.parseInt(String(value ?? '').trim(), 10);
    return Number.isFinite(normalized) ? normalized : fallback;
}

function parseBoolean(value, fallback = false) {
    if (value === null || value === undefined || value === '') return fallback;
    const normalized = String(value).trim().toLowerCase();
    if (['1', 'true', 'yes', 'on'].includes(normalized)) return true;
    if (['0', 'false', 'no', 'off'].includes(normalized)) return false;
    return fallback;
}

function parseMySqlUrl(uri) {
    const parsed = new URL(uri);
    return {
        host: parsed.hostname,
        port: normalizeInteger(parsed.port, 3306),
        database: parsed.pathname.replace(/^\/+/, ''),
        user: decodeURIComponent(parsed.username || ''),
        password: decodeURIComponent(parsed.password || ''),
    };
}

function stripHtml(value) {
    return normalizeHtmlText(value);
}

function encodeUrlPath(pathValue) {
    return String(pathValue || '')
        .split('/')
        .filter(Boolean)
        .map((part) => encodeURIComponent(part))
        .join('/');
}

function buildExternalPhotoUrl(row) {
    const dir = normalizeString(row.photo_dir);
    const file = normalizeString(row.photo_file);
    if (!dir || !file) return null;

    const fileType = normalizeString(row.photo_file_type);
    const filename = file.includes('.') || !fileType
        ? file
        : `${file}.${fileType.replace(/^\.+/, '')}`;

    return PRODUCT_PHOTO_BASE_URL + [encodeUrlPath(dir), encodeUrlPath(filename)].filter(Boolean).join('/');
}

function canUpdateProductPhotoFromExternal(existingImagePath) {
    const imagePath = normalizeString(existingImagePath);
    return !imagePath || imagePath.startsWith(PRODUCT_PHOTO_BASE_URL);
}

function getMySqlConfig(env) {
    const uri = normalizeString(env.EXTERNAL_PRODUCTS_MYSQL_URL);
    const host = normalizeString(env.EXTERNAL_PRODUCTS_MYSQL_HOST);
    const database = normalizeString(env.EXTERNAL_PRODUCTS_MYSQL_DATABASE);
    const user = normalizeString(env.EXTERNAL_PRODUCTS_MYSQL_USER);

    if (!uri && (!host || !database || !user)) return null;

    const baseConfig = uri
        ? parseMySqlUrl(uri)
        : {
              host,
              port: normalizeInteger(env.EXTERNAL_PRODUCTS_MYSQL_PORT, 3306),
              database,
              user,
              password: env.EXTERNAL_PRODUCTS_MYSQL_PASSWORD || '',
          };

    return {
        ...baseConfig,
        charset: env.EXTERNAL_PRODUCTS_MYSQL_CHARSET || 'utf8',
        connectTimeout: normalizeInteger(env.EXTERNAL_PRODUCTS_MYSQL_CONNECT_TIMEOUT_MS, 10000),
        ssl: parseBoolean(env.EXTERNAL_PRODUCTS_MYSQL_SSL, false) ? {} : undefined,
    };
}

function getSyncConfig(env) {
    return {
        enabled: parseBoolean(env.EXTERNAL_PRODUCTS_SYNC_ENABLED, Boolean(getMySqlConfig(env))),
        hour: normalizeInteger(env.EXTERNAL_PRODUCTS_SYNC_HOUR, DEFAULT_SYNC_HOUR),
        runOnStartup: parseBoolean(env.EXTERNAL_PRODUCTS_SYNC_ON_STARTUP, true),
        mysql: getMySqlConfig(env),
    };
}

function millisecondsUntilNextHour(hour) {
    const now = new Date();
    const nextRun = new Date(now);
    nextRun.setHours(hour, 0, 0, 0);

    if (nextRun <= now) {
        nextRun.setDate(nextRun.getDate() + 1);
    }

    return nextRun.getTime() - now.getTime();
}

function buildDepartmentsByShortcut(departments) {
    return new Map(
        departments
            .map((department) => [normalizeDepartmentCode(department.shortcut), department])
            .filter(([shortcut]) => Boolean(shortcut)),
    );
}

function getProductKey(skuCode) {
    return normalizeSku(skuCode) || '';
}

function createExternalProductData(row, departmentId, importedAt) {
    const skuCode = normalizeSku(row.nr_kat);
    const model = stripHtml(row.tytul2) || stripHtml(row.tytul) || skuCode;
    const weightKg = normalizeNumber(row.weight_value);
    const imagePath = buildExternalPhotoUrl(row);
    const warehousePosition = normalizeString(row.pozycja_magazynowa);

    return {
        departmentId,
        skuCode,
        model,
        dimension: null,
        warehousePosition,
        imagePath,
        weightKg,
        assignedToId: null,
        manufacturing: null,
        sourceDetails: {
            source: SOURCE_NAME,
            importedAt,
            externalId: row.id,
            idKat: row.id_kat || null,
            departmentSign: row.department_sign || null,
            title: row.tytul || null,
            title2: row.tytul2 || null,
            warehousePosition,
            matrixPosition: row.pozycja_matrycy || null,
            quantity: row.quantity ?? null,
            productPhotos: imagePath ? [imagePath] : [],
            weightParamId: WEIGHT_PARAM_ID,
            weightRaw: row.weight_value ?? null,
        },
    };
}

async function fetchExternalProducts(mysqlConfig) {
    const connection = await mysql.createConnection(mysqlConfig);
    try {
        const [rows] = await connection.execute(
            `
            SELECT
                p.id,
                p.id_kat,
                p.status,
                p.tytul,
                p.tytul2,
                p.nr_kat,
                p.pozycja_magazynowa,
                p.department_sign,
                p.pozycja_matrycy,
                p.quantity,
                photo.dir AS photo_dir,
                photo.file AS photo_file,
                photo.file_type AS photo_file_type,
                weight_param.value AS weight_value
            FROM products p
            LEFT JOIN products_2_params weight_param
                ON weight_param.product_id = p.id
                AND weight_param.param_id = ?
            LEFT JOIN photos photo
                ON photo.id = (
                    SELECT photo_inner.id
                    FROM photos photo_inner
                    WHERE photo_inner.type_id = p.id
                    ORDER BY photo_inner.sort ASC, photo_inner.id ASC
                    LIMIT 1
                )
            WHERE p.status = 1
                AND p.nr_kat IS NOT NULL
                AND TRIM(p.nr_kat) <> ''
            ORDER BY p.id ASC
            `,
            [WEIGHT_PARAM_ID],
        );

        return rows;
    } finally {
        await connection.end();
    }
}

function createExternalProductsSyncService({ db, env = process.env, logger = console }) {
    const config = getSyncConfig(env);
    let timer = null;
    let running = false;

    function log(message) {
        logger.log(`[external-products-sync] ${message}`);
    }

    function warn(message) {
        logger.warn(`[external-products-sync] ${message}`);
    }

    function error(message, cause) {
        logger.error(`[external-products-sync] ${message}`, cause);
    }

    async function syncOnce() {
        if (!config.enabled) {
            log('Synchronization disabled.');
            return null;
        }

        if (!config.mysql) {
            warn('MySQL configuration missing. Set EXTERNAL_PRODUCTS_MYSQL_URL or host/database/user variables.');
            return null;
        }

        if (running) {
            warn('Previous synchronization is still running. Skipping this run.');
            return null;
        }

        running = true;
        const stats = {
            fetched: 0,
            created: 0,
            skippedExistingSku: 0,
            skippedNoDepartment: 0,
            skippedNoSku: 0,
            skippedDuplicateExternal: 0,
            updatedPhotos: 0,
            updatedWarehousePositions: 0,
        };

        try {
            const [externalProducts, departments, existingProducts] = await Promise.all([
                fetchExternalProducts(config.mysql),
                db.prisma.department.findMany({
                    select: {
                        id: true,
                        shortcut: true,
                    },
                }),
                db.prisma.product.findMany({
                    select: {
                        id: true,
                        departmentId: true,
                        skuCode: true,
                        imagePath: true,
                        warehousePosition: true,
                    },
                }),
            ]);

            stats.fetched = externalProducts.length;

            const departmentsByShortcut = buildDepartmentsByShortcut(departments);
            const existingKeys = new Set(
                existingProducts
                    .map((product) => getProductKey(product.skuCode))
                    .filter(Boolean),
            );
            const existingByKey = new Map(
                existingProducts
                    .map((product) => [getProductKey(product.skuCode), product])
                    .filter(([key]) => Boolean(key)),
            );
            const seenExternalKeys = new Set();
            const productsToCreate = [];
            const productUpdatesById = new Map();
            const importedAt = new Date().toISOString();

            for (const row of externalProducts) {
                const skuCode = normalizeSku(row.nr_kat);
                if (!skuCode) {
                    stats.skippedNoSku++;
                    continue;
                }

                const departmentCode = normalizeDepartmentCode(row.department_sign);
                const department = departmentCode ? departmentsByShortcut.get(departmentCode) : null;
                if (!department) {
                    stats.skippedNoDepartment++;
                    continue;
                }

                const productKey = getProductKey(skuCode);
                if (seenExternalKeys.has(productKey)) {
                    stats.skippedDuplicateExternal++;
                    continue;
                }
                seenExternalKeys.add(productKey);

                if (existingKeys.has(productKey)) {
                    const existingProduct = existingByKey.get(productKey);
                    const imagePath = buildExternalPhotoUrl(row);
                    const warehousePosition = normalizeString(row.pozycja_magazynowa);
                    if (
                        existingProduct
                        && imagePath
                        && existingProduct.imagePath !== imagePath
                        && canUpdateProductPhotoFromExternal(existingProduct.imagePath)
                    ) {
                        productUpdatesById.set(existingProduct.id, {
                            ...(productUpdatesById.get(existingProduct.id) || {}),
                            id: existingProduct.id,
                            imagePath,
                        });
                    }
                    if (
                        existingProduct
                        && existingProduct.warehousePosition !== warehousePosition
                    ) {
                        productUpdatesById.set(existingProduct.id, {
                            ...(productUpdatesById.get(existingProduct.id) || {}),
                            id: existingProduct.id,
                            warehousePosition,
                        });
                    }
                    stats.skippedExistingSku++;
                    continue;
                }

                productsToCreate.push(createExternalProductData(row, department.id, importedAt));
                existingKeys.add(productKey);
            }

            if (productsToCreate.length > 0) {
                const result = await db.prisma.product.createMany({
                    data: productsToCreate,
                    skipDuplicates: true,
                });
                stats.created = result.count;
            }

            const productUpdates = [...productUpdatesById.values()];
            if (productUpdates.length > 0) {
                await db.prisma.$transaction(
                    productUpdates.map((productUpdate) => db.prisma.product.update({
                        where: { id: productUpdate.id },
                        data: {
                            ...(productUpdate.imagePath !== undefined ? { imagePath: productUpdate.imagePath } : {}),
                            ...(productUpdate.warehousePosition !== undefined
                                ? { warehousePosition: productUpdate.warehousePosition }
                                : {}),
                        },
                    })),
                );
                stats.updatedPhotos = productUpdates.filter(
                    (productUpdate) => productUpdate.imagePath !== undefined,
                ).length;
                stats.updatedWarehousePositions = productUpdates.filter(
                    (productUpdate) => productUpdate.warehousePosition !== undefined,
                ).length;
            }

            log(
                `Done. fetched=${stats.fetched}, created=${stats.created}, existing=${stats.skippedExistingSku}, `
                + `noDepartment=${stats.skippedNoDepartment}, noSku=${stats.skippedNoSku}, `
                + `duplicateExternal=${stats.skippedDuplicateExternal}, updatedPhotos=${stats.updatedPhotos}, `
                + `updatedWarehousePositions=${stats.updatedWarehousePositions}`,
            );

            return stats;
        } catch (syncError) {
            error('Synchronization failed:', syncError);
            return null;
        } finally {
            running = false;
        }
    }

    function scheduleNextRun() {
        if (!config.enabled) return;

        const delay = millisecondsUntilNextHour(config.hour);
        timer = setTimeout(async () => {
            await syncOnce();
            scheduleNextRun();
        }, delay);

        if (typeof timer.unref === 'function') timer.unref();
        log(`Next synchronization scheduled in ${Math.round(delay / 60000)} minutes.`);
    }

    function start() {
        if (!config.enabled) {
            log('Synchronization disabled. Provide MySQL env variables or set EXTERNAL_PRODUCTS_SYNC_ENABLED=true.');
            return;
        }

        if (config.runOnStartup) {
            syncOnce();
        }
        scheduleNextRun();
    }

    function stop() {
        if (timer) {
            clearTimeout(timer);
            timer = null;
        }
    }

    return {
        start,
        stop,
        syncOnce,
    };
}

module.exports = createExternalProductsSyncService;
