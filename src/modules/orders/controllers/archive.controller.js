const { getClientIp } = require('./request-helpers');

function createArchiveController({ archiveService }) {
    function createArchiveHandlers(table) {
        function appendArchive(req, res) {
            if (!req.body || !req.body.id) {
                return res.status(400).json({ error: 'Missing archive order id' });
            }

            archiveService.appendArchive(table, req.body, (error, result) => {
                if (error?.code === 'MALFORMED_DATA') {
                    return res.status(500).json({ error: 'Malformed archive data' });
                }
                if (error?.code === 'CONFLICT_RETRY') {
                    return res.status(409).json({ error: 'Conflict retry failed' });
                }
                if (error) return res.status(500).json({ error: 'Database error' });
                res.json(result);
            });
        }

        function getArchive(req, res) {
            archiveService.getArchive(table, req.query, (error, data) => {
                if (error) res.status(500).send(`Error fetching ${table}`);
                else res.json(data);
            });
        }

        return { appendArchive, getArchive };
    }

    function createBrakiArchiveHandlers(
        table,
        { filterByRange = false, broadcastPost = true } = {},
    ) {
        function getArchive(req, res) {
            archiveService.getBrakiArchive(table, req.query, filterByRange, (error, data) => {
                if (error?.code === 'MALFORMED_DATA') {
                    return res.status(500).json({ error: 'Malformed archive data' });
                }
                if (error) return res.status(500).json({ error: 'Database error' });
                res.json(data);
            });
        }

        function saveArchive(req, res) {
            archiveService.saveBrakiArchive(
                table,
                req.body,
                getClientIp(req),
                broadcastPost,
                (error) => {
                    if (error?.code === 'CONFLICT') {
                        return res.status(409).json({ error: 'Conflict' });
                    }
                    if (error) return res.status(500).json({ error: 'Database error' });
                    res.json({ success: true });
                },
            );
        }

        return { getArchive, saveArchive };
    }

    return {
        createBrakiArchiveHandlers,
        createArchiveHandlers,
    };
}

module.exports = createArchiveController;
