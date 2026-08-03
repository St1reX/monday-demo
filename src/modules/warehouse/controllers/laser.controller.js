function createLaserController({ laserService }) {
    function getLasers(req, res) {
        laserService.getLasers((error, lasers) => {
            if (error) return res.status(500).json({ error: 'Database error' });
            res.json(lasers);
        });
    }

    function getLaserOrders(req, res) {
        if (!req.query.type) return res.status(400).json({ error: 'Missing type parameter' });
        laserService.getLaserOrders(req.query.type, (orders) => res.json(orders));
    }

    function getLaserStatuses(req, res) {
        laserService.getLaserStatuses()
            .then((statuses) => res.json(statuses))
            .catch(() => res.status(500).json({ error: 'Database error' }));
    }

    function updateLaserStatus(req, res) {
        const { id, table, tab, newStatus, laserType } = req.body;
        if (!id || !table || !newStatus) return res.status(400).json({ error: 'Missing parameters' });

        laserService.updateLaserStatus({ id, table, tab, newStatus, laserType }, (error, result) => {
            if (error?.code === 'INVALID_SOURCE') return res.status(400).json({ error: 'Invalid source' });
            if (error?.code === 'INVALID_STATUS') return res.status(400).json({ error: 'Invalid status' });
            if (error?.code === 'NOT_FOUND') return res.status(404).json({ error: 'Order not found' });
            if (error?.code === 'SAVE') return res.status(500).json({ error: 'Failed to save data' });
            if (error) return res.status(500).json({ error: 'Failed to Fetch data' });
            res.json(result);
        });
    }

    function getLaserHistory(req, res) {
        laserService.getLaserHistory(req.query.type, parseInt(req.query.days) || 1, (error, history) => {
            if (error) return res.status(500).json({ error: 'Database error' });
            res.json(history);
        });
    }

    return { getLaserHistory, getLaserOrders, getLaserStatuses, getLasers, updateLaserStatus };
}

module.exports = createLaserController;
