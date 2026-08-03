const bodyParser = require('body-parser');
const cors = require('cors');
const express = require('express');
const path = require('path');
const cookieParser = require('cookie-parser');
const promBundle = require('express-prom-bundle');

const {
    createSessionMiddleware,
    createRememberMeMiddleware,
    protectDepartmentRoutes,
} = require('../modules/admin/middleware/session.middleware');

function configureExpressApp({ app, db, rootDir, preStaticMiddlewares = [] }) {
    app.use(cors({
        origin: true,
        credentials: true,
    }));

    const sessionMiddleware = createSessionMiddleware({ prisma: db.prisma });
    app.use(sessionMiddleware);

    const cookieParserMiddleware = cookieParser();
    const rememberMeMiddleware = createRememberMeMiddleware(db);
    app.use(cookieParserMiddleware);
    app.use(rememberMeMiddleware);

    app.use(bodyParser.json({ limit: '500mb' }));
    app.use(bodyParser.urlencoded({ limit: '500mb', extended: true }));

    const metricsMiddleware = promBundle({
        includeMethod: true,
        includePath: true,
        includeStatusCode: true,

        metricsPath: '/metrics',

        promClient: {
            collectDefaultMetrics: {},
        },
    });
    app.use(metricsMiddleware);

    app.use(protectDepartmentRoutes);

    preStaticMiddlewares.forEach(({ path: middlewarePath, handlers }) => {
        app.use(middlewarePath, ...handlers);
    });

    app.use(
        express.static(path.join(rootDir, 'public'), {
            setHeaders: (res, filePath) => {
                if (filePath.endsWith('.json') && filePath.includes('dzialy')) {
                    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
                    res.setHeader('Pragma', 'no-cache');
                    res.setHeader('Expires', '0');
                }
            },
        }),
    );

    return { cookieParserMiddleware, rememberMeMiddleware, sessionMiddleware };
}

module.exports = configureExpressApp;
