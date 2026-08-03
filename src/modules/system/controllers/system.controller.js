function createSystemController({ systemService }) {
    function getHealth(req, res) {
        res.json(systemService.getHealth());
    }

    return { getHealth };
}

module.exports = createSystemController;
