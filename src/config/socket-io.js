const { Server } = require('socket.io');
const { setupSocketPresence } = require('../shared/sockets/presence');

function runMiddleware(middleware, req, res) {
    return new Promise((resolve, reject) => {
        middleware(req, res, (error) => {
            if (error) reject(error);
            else resolve();
        });
    });
}

function createSocketIoServer({
    server,
    sessionMiddleware,
    cookieParserMiddleware,
    rememberMeMiddleware,
}) {
    const io = new Server(server, {
        path: '/socket.io/',
        cors: {
            origin: true,
            methods: ['GET', 'POST'],
            credentials: true,
        },
        maxHttpBufferSize: 10 * 1024 * 1024,
        pingTimeout: 60000,
        pingInterval: 25000,
    });

    io.use(async (socket, next) => {
        try {
            await runMiddleware(sessionMiddleware, socket.request, {});
            if (cookieParserMiddleware) {
                await runMiddleware(cookieParserMiddleware, socket.request, {});
            }
            if (rememberMeMiddleware) {
                await runMiddleware(rememberMeMiddleware, socket.request, {});
            }

            if (!socket.request.session?.user) {
                return next(new Error('Unauthorized. Please login.'));
            }

            socket.data.user = socket.request.session.user;
            return next();
        } catch (error) {
            return next(error);
        }
    });

    setupSocketPresence({ io });

    return io;
}

module.exports = createSocketIoServer;
