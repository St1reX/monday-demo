function createDepartmentConfigController({ departmentConfigService }) {
    function sendResult(res, error, result) {
        if (error) return res.status(error.status || 500).json({ error: error.message });
        res.json(result);
    }

    function simpleHandler(method) {
        return (req, res) => departmentConfigService[method]((error, result) => sendResult(res, error, result));
    }

    return {
        getDepartmentStatuses: (req, res) =>
            departmentConfigService.getStatuses(
                {
                    departmentSlug: req.params.departmentSlug,
                    type: req.query.type,
                },
                (error, result) => sendResult(res, error, result),
            ),
        listDepartments: simpleHandler('listDepartments'),
        getProductionSchedule: (req, res) =>
            departmentConfigService.getProductionSchedule(
                req.params.departmentSlug,
                (error, result) => sendResult(res, error, result),
            ),
        saveProductionSchedule: (req, res) =>
            departmentConfigService.saveProductionSchedule(
                req.params.departmentSlug,
                req.body?.data || req.body || {},
                (error, result) => sendResult(res, error, result),
            ),
    };
}

module.exports = createDepartmentConfigController;
