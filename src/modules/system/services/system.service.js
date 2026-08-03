function createSystemService({ io }) {
    function getHealth() {
        return {
            status: 'ok',
            timestamp: Date.now(),
            uptime: process.uptime(),
            memory: process.memoryUsage(),
            connections: io.sockets.sockets.size,
        };
    }

    return { getHealth };
}

module.exports = createSystemService;
