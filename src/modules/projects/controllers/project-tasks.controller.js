const fs = require('fs');

function createProjectTasksController({ projectTasksService, uploadTaskCommentImage }) {
    function handleResult(res, error, result) {
        if (!error) return res.json(result);
        if (error.code === 'NOT_FOUND') return res.status(404).json({ error: error.message });
        if (error.code === 'FORBIDDEN') return res.status(403).json({ error: error.message });
        res.status(500).json({ error: error.message || 'Database error' });
    }

    function getTasks(req, res) {
        projectTasksService.getTasks(req.session.user.id, req.query, (error, result) =>
            handleResult(res, error, result),
        );
    }

    function listStatuses(req, res) {
        projectTasksService.listStatuses((error, result) =>
            handleResult(res, error, result),
        );
    }

    function getUnreadCounts(req, res) {
        projectTasksService.getUnreadCounts(req.session.user.id, (error, result) =>
            handleResult(res, error, result),
        );
    }

    function getTask(req, res) {
        projectTasksService.getTask(req.params.id, req.session.user, (error, result) =>
            handleResult(res, error, result),
        );
    }

    function createTask(req, res) {
        if (!req.body.title) return res.status(400).json({ error: 'Tytuł zadania jest wymagany' });
        projectTasksService.createTask(req.body, req.session.user, (error, result) =>
            handleResult(res, error, result),
        );
    }

    function updateTask(req, res) {
        const hasUpdates = ['title', 'description', 'category_id', 'status', 'priority'].some(
            (field) => req.body[field] !== undefined,
        );
        if (!hasUpdates) return res.status(400).json({ error: 'Brak pól do aktualizacji' });

        projectTasksService.updateTask(req.params.id, req.body, req.session.user, (error, result) =>
            handleResult(res, error, result),
        );
    }

    function deleteTask(req, res) {
        projectTasksService.deleteTask(req.params.id, req.session.user, (error, result) =>
            handleResult(res, error, result),
        );
    }

    function addComment(req, res) {
        const cleanupUploadedFile = () => {
            if (req.file?.path) {
                fs.unlink(req.file.path, (error) => {
                    if (error) console.error('Error removing unused task comment image:', error);
                });
            }
        };

        const finish = (comment, imagePath) => {
            if (!comment || !comment.trim()) {
                cleanupUploadedFile();
                return res.status(400).json({ error: 'Komentarz nie może być pusty' });
            }
            projectTasksService.addComment(
                req.params.id,
                { comment, imagePath },
                req.session.user,
                (error, result) => {
                    if (error) cleanupUploadedFile();
                    handleResult(res, error, result);
                },
            );
        };

        if (!(req.headers['content-type'] || '').includes('multipart/form-data')) {
            return finish(req.body.comment, null);
        }

        uploadTaskCommentImage.single('image')(req, res, (error) => {
            if (error) {
                return res.status(400).json({ error: 'Błąd przesyłania pliku: ' + error.message });
            }
            finish(
                req.body.comment,
                req.file ? `dzialy/Uzytkownik/komentarze-zdjecia/${req.file.filename}` : null,
            );
        });
    }

    function getComments(req, res) {
        projectTasksService.getComments(req.params.id, req.session.user, (error, result) =>
            handleResult(res, error, result),
        );
    }

    function deleteComment(req, res) {
        projectTasksService.deleteComment(
            req.params.taskId,
            req.params.commentId,
            req.session.user,
            (error, result) => handleResult(res, error, result),
        );
    }

    function assignUser(req, res) {
        if (!req.body.userId) return res.status(400).json({ error: 'User ID is required' });
        projectTasksService.assignUser(
            req.params.id,
            req.body.userId,
            req.session.user,
            (error, result) => handleResult(res, error, result),
        );
    }

    function unassignUser(req, res) {
        projectTasksService.unassignUser(
            req.params.id,
            req.params.userId,
            req.session.user,
            (error, result) => handleResult(res, error, result),
        );
    }

    function getActivity(req, res) {
        projectTasksService.getActivity(req.params.id, req.session.user, (error, result) =>
            handleResult(res, error, result),
        );
    }

    function getMyTasksCount(req, res) {
        projectTasksService.getMyTasksCount(req.session.user.id, (error, result) =>
            handleResult(res, error, result),
        );
    }

    function markTaskAsRead(req, res) {
        projectTasksService.markTaskAsRead(req.params.id, req.session.user, (error, result) =>
            handleResult(res, error, result),
        );
    }

    function getUnreadTotal(req, res) {
        projectTasksService.getUnreadTotal(req.session.user.id, (error, result) =>
            handleResult(res, error, result),
        );
    }

    return {
        addComment,
        assignUser,
        createTask,
        deleteComment,
        deleteTask,
        getActivity,
        getComments,
        getMyTasksCount,
        getTask,
        getTasks,
        listStatuses,
        getUnreadCounts,
        getUnreadTotal,
        markTaskAsRead,
        unassignUser,
        updateTask,
    };
}

module.exports = createProjectTasksController;
