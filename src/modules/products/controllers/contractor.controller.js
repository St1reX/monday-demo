const { sendJson } = require('./response');

function createContractorController({ contractorService, contractorPhotoUpload }) {
    function validateDepartment(req, res, next) {
        if (!contractorService.isValidDepartment(req.params.dept)) {
            return res.status(400).json({ error: 'Nieprawidłowy dział' });
        }
        next();
    }
    function uploadContractorPhoto(req, res, next) {
        contractorPhotoUpload.single('photo')(req, res, next);
    }
    function getContractors(req, res) {
        contractorService.getContractors(req.params.dept, (error, result) =>
            sendJson(res, error, result),
        );
    }
    function addContractor(req, res) {
        contractorService.addContractor(req.file, req.body, (error, result) =>
            sendJson(res, error, result),
        );
    }
    function deleteContractor(req, res) {
        if (!req.params.name)
            return res.status(400).json({ error: 'Brak nazwy firmy do usunięcia' });
        contractorService.deleteContractor(req.params.dept, req.params.name, (error, result) =>
            sendJson(res, error, result),
        );
    }
    return {
        addContractor,
        deleteContractor,
        getContractors,
        uploadContractorPhoto,
        validateDepartment,
    };
}

module.exports = createContractorController;
