function createGracefulShutdown({
    saveNicknames,
    saveOrderLogs,
    db,
    server,
}) {
    return async function gracefulShutdown(signal) {
        console.log(`\n${signal} received.Starting graceful shutdown...`);

        try {
            saveNicknames();
            saveOrderLogs();

            await new Promise((resolve) => {
                db.close((err) => {
                    if (err) console.error('Error closing database:', err);
                    resolve();
                });
            });

            await new Promise((resolve) => {
                server.close(() => {
                    resolve();
                });
                setTimeout(() => {
                    resolve();
                }, 10000);
            });

            console.log('Graceful shutdown completed');
            process.exit(0);
        } catch (error) {
            console.error('Error during graceful shutdown:', error);
            process.exit(1);
        }
    };
}

module.exports = createGracefulShutdown;
