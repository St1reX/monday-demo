const { sendJson } = require('./response');

function createDxfController({ dxfService }) {
    const filename = (method) => (req, res) =>
        dxfService[method](req.params.filename, (error, result) => sendJson(res, error, result));
    const skuNumber = (method) => (req, res) =>
        dxfService[method](req.params.skuNumber, (error, result) => sendJson(res, error, result));
    const remove = (method) => (req, res) =>
        dxfService[method](req.body.filename, (error, result) => sendJson(res, error, result));
    const upload = (method) => (req, res) =>
        dxfService[method](req.file, req.body.skuCode, (error, result) => sendJson(res, error, result));

    function download(method, includeFilename, handleDownloadError = false) {
        return (req, res) => {
            dxfService[method](req.params.filename, (error, result) => {
                if (error) return sendJson(res, error);
                const downloadCallback = handleDownloadError
                    ? (downloadError) => {
                          if (downloadError) {
                              console.error('Error downloading DXF file for progi:', downloadError);
                              res.status(500).json({ error: 'Błąd podczas pobierania pliku' });
                          }
                      }
                    : undefined;
                if (includeFilename && downloadCallback) {
                    return res.download(result.filePath, result.filename, downloadCallback);
                }
                if (includeFilename) return res.download(result.filePath, result.filename);
                res.download(result.filePath);
            });
        };
    }

    return {
        deleteProgiDxf: remove('deleteProgiDxf'),
        downloadProgiDxf: download('downloadProgiDxf', true, true),
        listAllProgiDxf: (req, res) => dxfService.listAllProgiDxf((error, result) => sendJson(res, error, result)),
        listProgiDxf: skuNumber('listProgiDxf'),
        uploadProgiDxf: upload('uploadProgiDxf'),
    };
}

module.exports = createDxfController;
