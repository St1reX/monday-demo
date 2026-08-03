function createCuttingPalletsController({ cuttingPalletsService }) {
    function getCuttingPallets(req, res) {
        const tab = req.query.tab || 'default';

        cuttingPalletsService.getCuttingPallets(tab, (error, data) => {
            if (error) {
                console.error('[CUTTING PALLETS] Error fetching:', error.message);
                res.status(500).json({
                    error: 'Error fetching cutting pallets',
                    details: error.message,
                });
            } else {
                res.json(Array.isArray(data) ? data : []);
            }
        });
    }

    function saveCuttingPallets(req, res) {
        const tab = req.query.tab || 'default';

        cuttingPalletsService.saveCuttingPallets(tab, req.body, (error) => {
            if (error) {
                console.error('[CUTTING PALLETS] Error saving:', error);
                res.status(500).send('Error saving cutting pallets');
            } else {
                res.send('Cutting pallets saved');
            }
        });
    }

    return {
        getCuttingPallets,
        saveCuttingPallets,
    };
}

module.exports = createCuttingPalletsController;
