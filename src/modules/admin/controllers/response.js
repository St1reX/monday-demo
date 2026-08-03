function sendResult(res, error, result) {
    if (error) {
        return res.status(error.status || 500).json(
            error.body !== undefined ? error.body : { error: error.message },
        );
    }
    res.json(result);
}

module.exports = { sendResult };
