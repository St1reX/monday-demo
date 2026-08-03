const { sendResult } = require('./response');

function createStatsController({ statsService }) {
    function handler(method) {
        return (req, res) => statsService[method](
            { body: req.body, params: req.params, query: req.query },
            (error, result) => sendResult(res, error, result),
        );
    }
    function createStatsHandlers(table) {
        const handlers = statsService.createStatsHandlers(table);
        return {
            getStats: (req, res) => handlers.getStats((error, result) => sendResult(res, error, result)),
            saveStats: (req, res) => handlers.saveStats(req.body, (error, result) => sendResult(res, error, result)),
        };
    }
    return {
        createStatsHandlers,
        clearProductStats: handler('clearProductStats'),
        getAdminStatistics: handler('getAdminStatistics'),
        getCompanyStats: handler('getCompanyStats'),
        saveCompanyStats: handler('saveCompanyStats'),
    };
}

module.exports = createStatsController;
