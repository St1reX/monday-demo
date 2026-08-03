const bcrypt = require('bcrypt');
const fs = require('fs');
const path = require('path');
const {
    formatUserAccess,
    getAccessOptions,
    replaceUserAccess,
    syncUserAccessFromLegacyDepartment,
    toLegacyDepartmentValue,
    userAccessInclude,
} = require('../../permissions/access.service');
const { ALL_DEPARTMENTS, GLOBAL_SCOPE } = require('../../permissions/access.constants');

const DEMO_ADMIN_USERNAME = 'admin';
const DEMO_ADMIN_PASSWORD = 'admin123';

function serviceError(status, message, body, cause) {
    const error = new Error(message);
    error.status = status;
    error.body = body;
    error.cause = cause;
    return error;
}

function serviceResult(body, status = 200, extra = {}) {
    return { status, body, ...extra };
}

function isUniqueConstraintError(error) {
    return error?.code === 'P2002' || error?.message?.includes('UNIQUE constraint failed');
}

function toSessionUser(user) {
    if (!user) return null;
    const access = formatUserAccess(user);
    return {
        id: user.id,
        username: user.username,
        department: user.department,
        avatar: user.avatar,
        access,
    };
}

function toPublicUser(user) {
    return {
        id: user.id,
        username: user.username,
        department: user.department,
        avatar: user.avatar,
        access: formatUserAccess(user),
    };
}

function toAdminUser(user) {
    return {
        id: user.id,
        username: user.username,
        department: user.department,
        avatar: user.avatar,
        created_at: user.createdAt,
        access: formatUserAccess(user),
    };
}

function createAuthService({ db }) {
    async function grantDemoAdminAccess(userId) {
        const { departments, modules } = await getAccessOptions(db);

        await db.prisma.appUser.update({
            where: { id: userId },
            data: { department: ALL_DEPARTMENTS },
        });

        for (const department of departments) {
            await db.prisma.userDepartmentAccess.upsert({
                where: {
                    userId_departmentId: {
                        userId,
                        departmentId: department.id,
                    },
                },
                create: {
                    userId,
                    departmentId: department.id,
                    accessLevel: 'manage',
                },
                update: {
                    accessLevel: 'manage',
                },
            });
        }

        for (const module of modules) {
            await db.prisma.userModuleAccess.upsert({
                where: {
                    userId_moduleId_scopeKey: {
                        userId,
                        moduleId: module.id,
                        scopeKey: GLOBAL_SCOPE,
                    },
                },
                create: {
                    userId,
                    moduleId: module.id,
                    scopeKey: GLOBAL_SCOPE,
                    accessLevel: 'manage',
                },
                update: {
                    departmentId: null,
                    accessLevel: 'manage',
                },
            });
        }
    }

    async function ensureDemoAdminAccount() {
        let user = await db.prisma.appUser.findUnique({
            where: { username: DEMO_ADMIN_USERNAME },
            include: userAccessInclude(),
        });

        if (!user) {
            const hash = await bcrypt.hash(DEMO_ADMIN_PASSWORD, 10);
            user = await db.prisma.appUser.create({
                data: {
                    username: DEMO_ADMIN_USERNAME,
                    passwordHash: hash,
                    department: ALL_DEPARTMENTS,
                },
                include: userAccessInclude(),
            });
        }

        await grantDemoAdminAccess(user.id);

        return db.prisma.appUser.findUnique({
            where: { id: user.id },
            include: userAccessInclude(),
        });
    }

    async function register(input, callback) {
        const { username, password } = input.body;
        if (!username || !password) return callback(serviceError(400, 'Username and password required'));

        try {
            const hash = await bcrypt.hash(password, 10);
            await db.prisma.appUser.create({
                data: {
                    username,
                    passwordHash: hash,
                    department: null,
                },
            });
            callback(null, serviceResult({
                success: true,
                message: 'Registered successfully. Please wait for admin approval.',
            }, 201));
        } catch (error) {
            if (isUniqueConstraintError(error)) {
                return callback(serviceError(400, 'Username already exists'));
            }
            callback(serviceError(500, 'Server error', null, error));
        }
    }

    async function changePassword(input, callback) {
        if (!input.session?.user) return callback(serviceError(401, 'Not authorized'));

        const { currentPassword, newPassword } = input.body;
        const userId = Number(input.session.user.id);

        if (!currentPassword || !newPassword) return callback(serviceError(400, 'All fields are required'));
        if (newPassword.length < 4) return callback(serviceError(400, 'Password too short'));

        try {
            const user = await db.prisma.appUser.findUnique({
                where: { id: userId },
                select: { passwordHash: true },
            });
            if (!user) return callback(serviceError(404, 'User not found'));

            const match = await bcrypt.compare(currentPassword, user.passwordHash);
            if (!match) return callback(serviceError(401, 'Incorrect current password'));

            const newHash = await bcrypt.hash(newPassword, 10);
            await db.prisma.appUser.update({
                where: { id: userId },
                data: { passwordHash: newHash },
            });
            callback(null, serviceResult({ success: true, message: 'Password changed successfully' }));
        } catch (error) {
            callback(serviceError(500, 'Database error', null, error));
        }
    }

    async function uploadAvatarImage(input, callback) {
        if (!input.file) return callback(serviceError(400, 'Nie przesłano pliku'));
        if (!input.session?.user) return callback(serviceError(401, 'Not authorized'));

        const userId = Number(input.session.user.id);
        const avatarPath = `/ustawienia/avatars/${input.file.filename}`;

        try {
            const user = await db.prisma.appUser.findUnique({
                where: { id: userId },
                select: { avatar: true },
            });

            if (user?.avatar) {
                const oldPath = path.join(
                    __dirname,
                    '..',
                    '..',
                    '..',
                    '..',
                    'data',
                    'uploads',
                    'avatars',
                    path.basename(String(user.avatar)),
                );
                fs.promises.unlink(oldPath).catch((cleanupError) => {
                    if (cleanupError.code !== 'ENOENT') {
                        console.error('Error removing old avatar:', cleanupError);
                    }
                });
            }

            await db.prisma.appUser.update({
                where: { id: userId },
                data: { avatar: avatarPath },
            });
            if (input.session.user) input.session.user.avatar = avatarPath;

            callback(null, serviceResult({
                success: true,
                message: 'Zdjęcie profilowe zostało zaktualizowane',
                avatarUrl: avatarPath,
            }));
        } catch (error) {
            callback(serviceError(500, 'Database error', null, error));
        }
    }

    async function login(input, callback) {
        const { username, password } = input.body;

        try {
            const user = await db.prisma.appUser.findUnique({
                where: { username },
                include: userAccessInclude(),
            });
            if (!user) return callback(serviceError(401, 'Invalid credentials'));

            const match = await bcrypt.compare(password, user.passwordHash);
            if (!match) return callback(serviceError(401, 'Invalid credentials'));
            if (!input.session) return callback(serviceError(500, 'Session not initialized'));

            await syncUserAccessFromLegacyDepartment(db, user.id, user.department);
            const freshUser = await db.prisma.appUser.findUnique({
                where: { id: user.id },
                include: userAccessInclude(),
            });

            input.session.user = toSessionUser(freshUser || user);
            input.session.save((saveError) => {
                if (saveError) console.error('Session save error', saveError);
                callback(null, serviceResult({ success: true, user: input.session.user }));
            });
        } catch (error) {
            callback(serviceError(500, 'Database error', null, error));
        }
    }

    async function demoAdminLogin(input, callback) {
        if (!input.session) return callback(serviceError(500, 'Session not initialized'));

        try {
            const user = await ensureDemoAdminAccount();
            input.session.user = toSessionUser(user);
            input.session.save((saveError) => {
                if (saveError) console.error('Session save error', saveError);
                callback(null, serviceResult({ success: true, user: input.session.user }));
            });
        } catch (error) {
            callback(serviceError(500, 'Demo admin login failed', null, error));
        }
    }

    function logout(input, callback) {
        if (!input.session) {
            return callback(null, serviceResult({ success: true }, 200, { clearCookie: 'connect.sid' }));
        }

        input.session.destroy((error) => {
            if (error) return callback(serviceError(500, 'Logout failed', null, error));
            callback(null, serviceResult({ success: true }, 200, { clearCookie: 'connect.sid' }));
        });
    }

    async function getCurrentUser(input, callback) {
        if (!input.session?.user) return callback(null, serviceResult({ user: null }, 401));

        try {
            const user = await db.prisma.appUser.findUnique({
                where: { id: Number(input.session.user.id) },
                include: userAccessInclude(),
            });
            if (user) {
                await syncUserAccessFromLegacyDepartment(db, user.id, user.department);
                const freshUser = await db.prisma.appUser.findUnique({
                    where: { id: user.id },
                    include: userAccessInclude(),
                });
                input.session.user = toSessionUser(freshUser || user);
                return callback(null, serviceResult({ user: input.session.user }));
            }
            callback(null, serviceResult({ user: input.session.user }));
        } catch (error) {
            callback(serviceError(500, 'Database error', null, error));
        }
    }

    function getIdentity(input, callback) {
        if (!input.session?.user) return callback(serviceError(401, 'Not logged in'));

        callback(null, serviceResult({
            username: input.session.user.username,
            department: input.session.user.department,
            access: input.session.user.access,
        }));
    }

    async function getUsers(input, callback) {
        try {
            const users = await db.prisma.appUser.findMany({
                include: userAccessInclude(),
            });
            callback(null, serviceResult(users.map(toPublicUser)));
        } catch (error) {
            callback(serviceError(500, 'Database error', null, error));
        }
    }

    async function getAdminUsers(input, callback) {
        try {
            const users = await db.prisma.appUser.findMany({
                orderBy: { id: 'asc' },
                include: userAccessInclude(),
            });
            callback(null, serviceResult(users.map(toAdminUser)));
        } catch (error) {
            callback(serviceError(500, 'Database error', null, error));
        }
    }

    async function updateAdminUser(input, callback) {
        const {
            department,
            departmentAccesses,
            moduleAccesses,
        } = input.body;
        const userId = Number(input.params.id);
        const legacyDepartment = Array.isArray(departmentAccesses)
            ? toLegacyDepartmentValue(departmentAccesses)
            : department;

        try {
            await db.prisma.appUser.update({
                where: { id: userId },
                data: { department: legacyDepartment },
            });
            await replaceUserAccess(db, userId, {
                departmentAccesses,
                moduleAccesses,
                legacyDepartment,
            });
            callback(null, serviceResult({ success: true }));
        } catch (error) {
            callback(serviceError(500, 'Database error', null, error));
        }
    }

    async function changeAdminUserPassword(input, callback) {
        const { newPassword } = input.body;
        const userId = Number(input.params.id);

        if (!newPassword || newPassword.length < 4) {
            return callback(serviceError(400, 'Hasło musi mieć co najmniej 4 znaki'));
        }

        try {
            const hash = await bcrypt.hash(newPassword, 10);
            await db.prisma.appUser.update({
                where: { id: userId },
                data: { passwordHash: hash },
            });
            callback(null, serviceResult({ success: true, message: 'Hasło zostało zmienione' }));
        } catch (error) {
            callback(serviceError(500, 'Database error', null, error));
        }
    }

    async function createAdminUser(input, callback) {
        const { username, password, department, departmentAccesses, moduleAccesses } = input.body;
        if (!username || !password) return callback(serviceError(400, 'Username and password required'));
        const legacyDepartment = Array.isArray(departmentAccesses)
            ? toLegacyDepartmentValue(departmentAccesses)
            : department || null;

        try {
            const hash = await bcrypt.hash(password, 10);
            const user = await db.prisma.appUser.create({
                data: {
                    username,
                    passwordHash: hash,
                    department: legacyDepartment,
                },
            });
            await replaceUserAccess(db, user.id, {
                departmentAccesses,
                moduleAccesses,
                legacyDepartment,
            });
            callback(null, serviceResult({ success: true, userId: user.id }, 201));
        } catch (error) {
            if (isUniqueConstraintError(error)) {
                return callback(serviceError(400, 'Username already exists'));
            }
            callback(serviceError(500, 'Server error', null, error));
        }
    }

    async function deleteAdminUser(input, callback) {
        const userId = Number(input.params.id);
        if (input.session?.user && String(input.session.user.id) === String(userId)) {
            return callback(serviceError(400, 'Cannot delete yourself'));
        }

        try {
            const result = await db.prisma.appUser.deleteMany({ where: { id: userId } });
            if (result.count === 0) return callback(serviceError(404, 'User not found'));
            callback(null, serviceResult({ success: true }));
        } catch (error) {
            callback(serviceError(500, 'Database error', null, error));
        }
    }

    async function getAccessOptionsForAdmin(input, callback) {
        try {
            const options = await getAccessOptions(db);
            callback(null, serviceResult(options));
        } catch (error) {
            callback(serviceError(500, 'Database error', null, error));
        }
    }

    return {
        changeAdminUserPassword,
        changePassword,
        createAdminUser,
        deleteAdminUser,
        demoAdminLogin,
        getAccessOptionsForAdmin,
        getAdminUsers,
        getCurrentUser,
        getIdentity,
        getUsers,
        login,
        logout,
        register,
        updateAdminUser,
        uploadAvatarImage,
    };
}

module.exports = createAuthService;
