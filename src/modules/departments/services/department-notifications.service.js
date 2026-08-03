const { hasUserDepartmentAccess, hasUserModuleAccess } = require('../../permissions/access.service');

const PRODUCT_DEPARTMENTS = ['progi', 'blotniki', 'ss', 'opaski'];
const DEPARTMENTS = [...PRODUCT_DEPARTMENTS, 'laser', 'magazyn'];
const NOTIFICATION_TYPES = ['hurt', 'braki'];
const LAST_READ_FALLBACK = '1970-01-01T00:00:00.000Z';

function serviceError(status, message, cause) {
    const error = new Error(message);
    error.status = status;
    error.cause = cause;
    return error;
}

function createDepartmentNotificationsService({ db }) {
    const prisma = db.prisma;

    async function countOrdersForTypeAsync(dept, type, lastReadTime) {
        if (!PRODUCT_DEPARTMENTS.includes(dept)) return 0;

        if (type === 'hurt') {
            return prisma.order.count({
                where: {
                    type: 'standard',
                    isArchived: false,
                    updatedAt: { gt: new Date(lastReadTime) },
                    department: { slug: dept },
                },
            });
        }

        if (type === 'braki') {
            return prisma.brakiShortage.count({
                where: {
                    isArchived: false,
                    updatedAt: { gt: new Date(lastReadTime) },
                    department: { slug: dept },
                },
            });
        }

        return 0;
    }

    function countOrdersForType(dept, type, lastReadTime, callback) {
        countOrdersForTypeAsync(dept, type, lastReadTime)
            .then((count) => callback(null, count))
            .catch((error) => callback(serviceError(500, 'Błąd odczytu zamówień dla powiadomień', error)));
    }

    async function getLastReadSettingsAsync(userId, dept) {
        const settingKeyHurt = `last_read_${dept}_hurt`;
        const settingKeyBraki = `last_read_${dept}_braki`;
        const rows = await prisma.appUserSetting.findMany({
            where: {
                userId: Number(userId),
                settingKey: { in: [settingKeyHurt, settingKeyBraki] },
            },
            select: { settingKey: true, settingValue: true },
        });
        const settings = new Map(rows.map((row) => [row.settingKey, row.settingValue]));

        return {
            hurt: new Date(settings.get(settingKeyHurt) || LAST_READ_FALLBACK).getTime(),
            braki: new Date(settings.get(settingKeyBraki) || LAST_READ_FALLBACK).getTime(),
        };
    }

    function getLastReadSettings(userId, dept, callback) {
        getLastReadSettingsAsync(userId, dept)
            .then((settings) => callback(null, settings))
            .catch((error) => callback(serviceError(500, 'Błąd odczytu ustawień powiadomień', error)));
    }

    function countDepartmentNotifications(user, dept, callback) {
        const userId = user.id;

        getLastReadSettings(userId, dept, (settingsError, lastReadTimes) => {
            if (settingsError) return callback(settingsError);

            const canReadOrders = hasUserModuleAccess(user, 'orders', 'read', dept);
            const canReadShortages = hasUserModuleAccess(user, 'shortages', 'read', dept);

            Promise.all([
                canReadOrders ? countOrdersForTypeAsync(dept, 'hurt', lastReadTimes.hurt) : 0,
                canReadShortages ? countOrdersForTypeAsync(dept, 'braki', lastReadTimes.braki) : 0,
            ]).then(([hurtCount, brakiCount]) => {
                callback(null, { hurt: hurtCount, braki: brakiCount });
            }).catch((error) => callback(serviceError(500, 'Błąd liczenia powiadomień', error)));
        });
    }

    async function updateSettingAsync(tx, userId, settingKey, now) {
        await tx.appUserSetting.upsert({
            where: {
                userId_settingKey: {
                    userId: Number(userId),
                    settingKey,
                },
            },
            create: {
                userId: Number(userId),
                settingKey,
                settingValue: now,
            },
            update: { settingValue: now },
        });
    }

    function updateSetting(userId, settingKey, now, callback) {
        updateSettingAsync(prisma, userId, settingKey, now)
            .then(() => callback(null))
            .catch(callback);
    }

    function updateAllReadSettings(userId, dept, now, callback) {
        prisma.$transaction(async (tx) => {
            await updateSettingAsync(tx, userId, `last_read_${dept}_hurt`, now);
            await updateSettingAsync(tx, userId, `last_read_${dept}_braki`, now);
        }).then(() => {
            callback(null);
        }).catch((error) => {
            callback(serviceError(500, 'Błąd zapisu aktualizacji odczytu', error));
        });
    }

    function getLaserUnreadCount(userId, callback) {
        getLastReadSettings(userId, 'laser', (settingsError, lastReadTimes) => {
            if (settingsError) return callback(settingsError);

            Promise.all([
                prisma.orderItem.count({
                    where: {
                        laserId: { not: null },
                        cutAt: null,
                        OR: [
                            { workflowStatus: { is: null } },
                            { workflowStatus: { is: { isTerminal: false } } },
                        ],
                        updatedAt: { gt: new Date(lastReadTimes.hurt) },
                        order: { isArchived: false },
                    },
                }),
                prisma.brakiShortage.count({
                    where: {
                        laserId: { not: null },
                        cutAt: null,
                        finishedAt: null,
                        isArchived: false,
                        updatedAt: { gt: new Date(lastReadTimes.braki) },
                    },
                }),
            ])
                .then(([hurtCount, brakiCount]) => {
                    callback(null, { count: hurtCount + brakiCount });
                })
                .catch((error) => callback(serviceError(500, 'Błąd liczenia zamówień lasera', error)));
        });
    }
    function getNotifications(user, callback) {
        const userId = user.id;
        const allowedDepts = DEPARTMENTS.filter((dept) => hasUserDepartmentAccess(user, dept, 'read'));

        if (allowedDepts.length === 0) {
            return callback(null, {});
        }

        Promise.all(allowedDepts.map((dept) => new Promise((resolve, reject) => {
            countDepartmentNotifications(user, dept, (error, counts) => {
                if (error) return reject(error);
                resolve([dept, counts.hurt + counts.braki]);
            });
        }))).then((entries) => {
            callback(null, Object.fromEntries(entries));
        }).catch(callback);
    }

    function getNotificationDetails(user, dept, callback) {
        if (!DEPARTMENTS.includes(dept)) {
            return callback(serviceError(400, 'Nieprawidłowy dział'));
        }

        countDepartmentNotifications(user, dept, (error, counts) => {
            if (error) return callback(error);

            callback(null, {
                hurt: counts.hurt,
                braki: counts.braki,
                laser: counts.braki,
            });
        });
    }

    function markAsRead(userId, dept, type, callback) {
        if (!DEPARTMENTS.includes(dept)) {
            return callback(serviceError(400, 'Nieprawidłowy dział'));
        }

        if (type !== 'all' && !NOTIFICATION_TYPES.includes(type)) {
            return callback(serviceError(400, 'Nieprawidłowy typ powiadomień'));
        }

        const now = new Date().toISOString();

        if (type === 'all') {
            updateAllReadSettings(userId, dept, now, (error) => {
                if (error) return callback(error);
                callback(null, { success: true });
            });
        } else {
            updateSetting(userId, `last_read_${dept}_${type}`, now, (error) => {
                if (error) return callback(serviceError(500, 'Błąd aktualizacji', error));
                callback(null, { success: true });
            });
        }
    }

    return {
        getLaserUnreadCount,
        getNotifications,
        getNotificationDetails,
        markAsRead,
    };
}

module.exports = createDepartmentNotificationsService;
