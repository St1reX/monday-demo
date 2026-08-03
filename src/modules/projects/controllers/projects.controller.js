function createProjectsController({ projectsService }) {
    function sendResult(res, error, result) {
        if (error) return res.status(500).json({ error: 'Database error' });
        res.json(result);
    }

    function getUsers(req, res) {
        projectsService.getUsers((error, users) => sendResult(res, error, users));
    }

    function getCategories(req, res) {
        projectsService.getCategories(req.session.user.id, (error, categories) =>
            sendResult(res, error, categories || []),
        );
    }

    return { getCategories, getUsers };
}

module.exports = createProjectsController;
