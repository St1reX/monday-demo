const { sendResult } = require('./response');

function createAccountingController({ accountingService }) {
    return {
        getAccountingData: (req, res) => accountingService.getAccountingData((error, result) => sendResult(res, error, result)),
        createAccountingEntry: (req, res) => accountingService.createAccountingEntry(req.body, (error, result) => sendResult(res, error, result)),
        deleteAccountingEntry: (req, res) => accountingService.deleteAccountingEntry(req.params.id, (error, result) => sendResult(res, error, result)),
    };
}

module.exports = createAccountingController;
