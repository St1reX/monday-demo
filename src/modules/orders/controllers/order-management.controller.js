const { getClientIp } = require('./request-helpers');

function createOrderManagementController({ orderManagementService }) {
    function completeOrder(req, res) {
        const { department, orderId, archiveOrder, clientId } = req.body;

        if (!department || !orderId || !archiveOrder) {
            return res.status(400).json({ error: 'Missing department, orderId or archiveOrder' });
        }

        orderManagementService.completeOrder(
            {
                department,
                orderId,
                archiveOrder,
                clientIp: getClientIp(req),
                completedBy:
                    req.session?.user?.username ||
                    req.session?.user?.realName ||
                    null,
                sourceClientId: clientId || null,
            },
            (error, result) => {
                if (error) return res.status(error.status).json({ error: error.message });
                res.json(result);
            },
        );
    }

    return { completeOrder };
}

module.exports = createOrderManagementController;
