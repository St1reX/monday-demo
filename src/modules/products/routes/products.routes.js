const createProductsController = require('../controllers/products.controller');
const createProductsService = require('../services/products.service');

function setupProductsRoutes(app, { baseDir, db, uploadNewProduct, requireAuth }) {
    const productsService = createProductsService({ baseDir, db });
    const controller = createProductsController({ productsService });

    productsService.ensureNewProductDirs();

    app.get('/api/products/departments', requireAuth, controller.getProductDepartments);
    app.get('/api/products', controller.getProducts);
    app.post('/api/products/add', requireAuth, uploadNewProduct, controller.addProduct);
    app.put('/api/products/:sku', requireAuth, uploadNewProduct, controller.updateProduct);
    app.delete('/api/products/:sku', requireAuth, controller.deleteProduct);
}

module.exports = setupProductsRoutes;
