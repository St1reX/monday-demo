function sendJson(res, error, result) {
    if (error) return res.status(error.status || 500).json({ error: error.message });
    res.json(result);
}

module.exports = { sendJson };
