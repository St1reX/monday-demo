const { sendResult } = require('./response');

function sendServiceResult(res, error, result) {
    if (error) return sendResult(res, error);
    if (result?.clearCookie) res.clearCookie(result.clearCookie);
    return res.status(result?.status || 200).json(result?.body ?? result);
}

function createAuthController({ authService, uploadAvatar }) {
    function handler(method) {
        return (req, res) => {
            const input = {
                body: req.body,
                file: req.file,
                params: req.params,
                query: req.query,
                session: req.session,
            };
            authService[method](input, (error, result) => sendServiceResult(res, error, result));
        };
    }

    return {
        changeAdminUserPassword: handler('changeAdminUserPassword'),
        changePassword: handler('changePassword'),
        createAdminUser: handler('createAdminUser'),
        deleteAdminUser: handler('deleteAdminUser'),
        demoAdminLogin: handler('demoAdminLogin'),
        getAccessOptionsForAdmin: handler('getAccessOptionsForAdmin'),
        getAdminUsers: handler('getAdminUsers'),
        getCurrentUser: handler('getCurrentUser'),
        getIdentity: handler('getIdentity'),
        getUsers: handler('getUsers'),
        login: handler('login'),
        logout: handler('logout'),
        register: handler('register'),
        updateAdminUser: handler('updateAdminUser'),
        uploadAvatar,
        uploadAvatarImage: handler('uploadAvatarImage'),
    };
}

module.exports = createAuthController;
