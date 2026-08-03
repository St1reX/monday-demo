const createProjectsController = require('../controllers/projects.controller');
const createProjectsService = require('../services/projects.service');

function setupProjectsRoutes(app, { db, requireAuth }) {
    const projectsService = createProjectsService({ db });
    const controller = createProjectsController({ projectsService });

    app.get('/api/projects/users', requireAuth, controller.getUsers);
    app.get('/api/projects/categories', requireAuth, controller.getCategories);
}

module.exports = setupProjectsRoutes;
