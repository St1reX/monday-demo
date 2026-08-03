const { sendJson } = require('./response');

function createProductsController({ productsService }) {
    function getProducts(req, res) {
        productsService.getProducts(req.query, (error, result) => sendJson(res, error, result));
    }

    function getProductDepartments(req, res) {
        productsService.getProductDepartments((error, result) => sendJson(res, error, result));
    }

    async function validateProductRequest(req, res) {
        const { department, id, name } = req.body;
        if (!department || !id || !name) {
            productsService.discardUploadedFiles(req.files);
            res.status(400).json({ error: 'Missing required fields: department, id, name' });
            return false;
        }
        if (!(await productsService.isValidDepartment(department))) {
            productsService.discardUploadedFiles(req.files);
            res.status(400).json({ error: 'Invalid department' });
            return false;
        }
        return true;
    }

    async function addProduct(req, res) {
        if (!(await validateProductRequest(req, res))) return;
        productsService.addProduct(req.body, req.files, (error, result) => sendJson(res, error, result));
    }

    async function updateProduct(req, res) {
        req.body.id = req.params.sku;
        if (!(await validateProductRequest(req, res))) return;
        productsService.updateProduct(req.body, req.files, (error, result) => sendJson(res, error, result));
    }

    function deleteProduct(req, res) {
        productsService.deleteProduct(
            { department: req.query.department || req.query.dept, id: req.params.sku },
            (error, result) => sendJson(res, error, result),
        );
    }

    return { addProduct, deleteProduct, getProductDepartments, getProducts, updateProduct };
}

module.exports = createProductsController;
