function createInventoryController({ inventoryService }) {
    function getPallets(req, res) {
        inventoryService.getPallets(req.query.tab || 'default', (error, data) => {
            if (error) return res.status(500).send('Error fetching pallets');
            res.json(data);
        });
    }

    function savePallets(req, res) {
        inventoryService.savePallets(req.query.tab || 'default', req.body, (error) => {
            if (error) return res.status(500).send('Error saving pallets');
            res.status(200).send('Pallets saved');
        });
    }

    function deletePallets(req, res) {
        inventoryService.deletePallets(req.query.tab || 'default', (error) => {
            if (error) return res.status(500).send('Error deleting pallets');
            res.status(200).send('Pallets deleted');
        });
    }

    function getRolls(req, res) {
        inventoryService.getRolls((error, data) => {
            if (error) return res.status(500).send('Error fetching rolls');
            res.json(data);
        });
    }

    function saveRolls(req, res) {
        inventoryService.saveRolls(req.body, (error) => {
            if (error) return res.status(500).send('Error saving rolls');
            res.status(200).send('Rolls saved');
        });
    }

    return { deletePallets, getPallets, getRolls, savePallets, saveRolls };
}

module.exports = createInventoryController;
