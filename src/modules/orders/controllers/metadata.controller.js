function sanitizeTabName(tab, context, res) {
    try {
        return decodeURIComponent(tab).replace(/['"\\\/:*?"<>|]/g, '_').trim();
    } catch (error) {
        console.error(`Error decoding tab parameter for ${context}:`, error);
        res.status(400).send('Invalid tab parameter encoding');
        return null;
    }
}

function createMetadataController({ metadataService }) {
    function getDates(req, res) {
        const tab = sanitizeTabName(req.query.tab || 'default', 'dates', res);
        if (!tab) return;

        metadataService.getDates(tab, (error, dates) => {
            if (error) {
                console.error('Error fetching dates:', error.message);
                res.status(500).send('Error fetching dates');
            } else {
                res.json(dates || { dateFrom: '', dateTo: '' });
            }
        });
    }

    function saveDates(req, res) {
        const tab = sanitizeTabName(req.query.tab || 'default', 'dates POST', res);
        if (!tab) return;

        const { dateFrom, dateTo } = req.body;
        metadataService.saveDates(tab, dateFrom, dateTo, (error) => {
            if (error) {
                console.error('Error saving dates:', error.message);
                res.status(500).send('Error saving dates');
            } else {
                res.status(200).send('Dates saved');
            }
        });
    }

    function deleteDates(req, res) {
        const tab = req.query.tab || 'default';
        metadataService.deleteDates(tab, (error) => {
            if (error) {
                console.error('Error deleting dates:', error.message);
                res.status(500).send('Error deleting dates');
            } else {
                res.status(200).send('Dates deleted');
            }
        });
    }

    return {
        deleteDates,
        getDates,
        saveDates,
    };
}

module.exports = createMetadataController;
