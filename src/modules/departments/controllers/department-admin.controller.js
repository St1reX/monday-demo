function createDepartmentAdminController({ departmentAdminService }) {
    function sendResult(res, error, result) {
        if (error) return res.status(error.status || 500).json({ error: error.message });
        res.status(result.status || 200).json(result.body);
    }

    function updateSKUDimension(req, res) {
        departmentAdminService.updateSKUDimension(req.body, (error, result) =>
            sendResult(res, error, result),
        );
    }

    return {
        updateSKUDimension,
    };
}

module.exports = createDepartmentAdminController;
