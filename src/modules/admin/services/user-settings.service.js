function serviceError(message, cause) {
    const error = new Error(message);
    error.cause = cause;
    return error;
}

function createUserSettingsService({ db }) {
    const { appUserSetting } = db.prisma;

    function getSettings(userId, callback) {
        appUserSetting.findMany({
            where: { userId: Number(userId) },
            select: { settingKey: true, settingValue: true },
        }).then((rows) => {
            const settings = {};
            rows.forEach((row) => { settings[row.settingKey] = row.settingValue; });
            callback(null, settings);
        }).catch((error) => callback(serviceError('Database error', error)));
    }

    function saveSetting(userId, key, value, callback) {
        const settingValue = typeof value === 'object' ? JSON.stringify(value) : String(value);
        appUserSetting.upsert({
            where: {
                userId_settingKey: {
                    userId: Number(userId),
                    settingKey: key,
                },
            },
            create: {
                userId: Number(userId),
                settingKey: key,
                settingValue,
            },
            update: { settingValue },
        }).then(() => {
            callback(null, { success: true });
        }).catch((error) => {
            console.error('Error saving user setting:', error.message);
            callback(serviceError('Database error', error));
        });
    }

    return { getSettings, saveSetting };
}

module.exports = createUserSettingsService;
