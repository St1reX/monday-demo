const { sendResult } = require('./response');

function createUserSettingsController({ userSettingsService }) {
    function getSettings(req, res) {
        userSettingsService.getSettings(req.session.user.id, (error, result) => sendResult(res, error, result));
    }
    function saveSetting(req, res) {
        if (!req.body.key) return res.status(400).json({ error: 'Setting key is required' });
        userSettingsService.saveSetting(req.session.user.id, req.body.key, req.body.value, (error, result) => sendResult(res, error, result));
    }
    return { getSettings, saveSetting };
}

module.exports = createUserSettingsController;
