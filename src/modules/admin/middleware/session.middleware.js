const session = require('express-session');
const { userAccessInclude, formatUserAccess } = require('../../permissions/access.service');

class PrismaSessionStore extends session.Store {
    constructor({ prisma }) {
        super();
        this.prisma = prisma;
    }

    get(sid, callback) {
        this.prisma.session
            .findUnique({ where: { sid } })
            .then((row) => {
                if (!row) return callback(null, null);
                if (Number(row.expired) <= Date.now()) {
                    return this.destroy(sid, () => callback(null, null));
                }
                callback(null, JSON.parse(row.sess));
            })
            .catch(callback);
    }

    set(sid, sess, callback) {
        const expires = sess.cookie?.expires
            ? new Date(sess.cookie.expires).getTime()
            : Date.now() + 24 * 60 * 60 * 1000;

        this.prisma.session
            .upsert({
                where: { sid },
                create: {
                    sid,
                    expired: BigInt(expires),
                    sess: JSON.stringify(sess),
                },
                update: {
                    expired: BigInt(expires),
                    sess: JSON.stringify(sess),
                },
            })
            .then(() => callback?.(null))
            .catch((error) => callback?.(error));
    }

    destroy(sid, callback) {
        this.prisma.session
            .deleteMany({ where: { sid } })
            .then(() => callback?.(null))
            .catch((error) => callback?.(error));
    }

    touch(sid, sess, callback) {
        const expires = sess.cookie?.expires
            ? new Date(sess.cookie.expires).getTime()
            : Date.now() + 24 * 60 * 60 * 1000;

        this.prisma.session
            .updateMany({
                where: { sid },
                data: { expired: BigInt(expires) },
            })
            .then(() => callback?.(null))
            .catch((error) => callback?.(error));
    }
}

function createSessionMiddleware({ prisma }) {
    return session({
        store: new PrismaSessionStore({ prisma }),
        secret: 'super-secret-key-change-me-in-production',
        resave: false,
        saveUninitialized: false,
        cookie: {
            secure: false,
            httpOnly: true,
            maxAge: 24 * 60 * 60 * 1000,
        },
    });
}

function createRememberMeMiddleware(db) {
    return (req, res, next) => {
        if (req.session && req.session.user) {
            return next();
        }

        const rememberToken = req.cookies?.remember_token;
        if (rememberToken) {
            db.prisma.rememberMeToken.findFirst({
                where: {
                    token: rememberToken,
                    expiresAt: { gt: new Date() },
                },
                include: {
                    user: { include: userAccessInclude() },
                },
            }).then((row) => {
                if (!row?.user) return next();
                req.session.user = {
                    id: row.user.id,
                    username: row.user.username,
                    department: row.user.department,
                    avatar: row.user.avatar,
                    access: formatUserAccess(row.user),
                };
                req.session.save((err) => {
                    if (err) console.error('Remember me session save error:', err);
                    next();
                });
            }).catch((error) => {
                console.error('Remember me lookup error:', error);
                next();
            });
        } else {
            next();
        }
    };
}

function protectDepartmentRoutes(req, res, next) {
    if (req.path.startsWith('/dzialy/')) {
        if (req.session && req.session.user) {
            return next();
        }
        return res.redirect('/logowanie/index.html');
    }
    next();
}

module.exports = {
    createSessionMiddleware,
    createRememberMeMiddleware,
    protectDepartmentRoutes,
};
