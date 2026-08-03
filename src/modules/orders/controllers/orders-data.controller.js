const { getClientIp, sanitizeTabName } = require('./request-helpers');

function createOrdersDataController({ ordersDataService, getNicknameByIp }) {
    function isBrakiTab(tab) {
        return tab === 'braki_orders' || String(tab || '').startsWith('braki_orders_');
    }

    function rejectBrakiOrdersEndpoint(res) {
        return res.status(400).json({ error: 'Use Braki API for shortages' });
    }

    function getSanitizedOrdersTab(req, res) {
        try {
            const tab = sanitizeTabName(req.query.tab || 'default');
            return isBrakiTab(tab) ? rejectBrakiOrdersEndpoint(res) : tab;
        } catch (error) {
            return res.status(400).json({ error: 'Invalid tab encoding' });
        }
    }

    function getModifiedBy(req, clientIp) {
        return (
            req.session?.user?.username ||
            req.session?.user?.realName ||
            getNicknameByIp(clientIp)
        );
    }

    function getModifiedById(req) {
        const userId = Number(req.session?.user?.id);
        return Number.isFinite(userId) && userId > 0 ? userId : null;
    }

    function getOrders(req, res) {
        const tab = getSanitizedOrdersTab(req, res);
        if (typeof tab !== 'string') return;

        ordersDataService.getOrders(tab, (error, orders) => {
            if (error) res.status(500).send('Error fetching orders');
            else res.json(orders);
        });
    }

    function saveOrders(req, res) {
        const clientIp = getClientIp(req);
        const tab = getSanitizedOrdersTab(req, res);
        if (typeof tab !== 'string') return;

        ordersDataService.saveOrders(
            tab,
            req.body,
            {
                clientIp,
                modifiedBy: getModifiedBy(req, clientIp),
                modifiedById: getModifiedById(req),
                sourceClientId: req.body?.clientId || req.headers['x-client-id'] || null,
            },
            (error) => {
                if (error?.code === 'ARCHIVE_CHECK') {
                    return res.status(500).send('Error checking archive before saving orders');
                }
                if (error?.code === 'BULK_BRAKI_SAVE_DISABLED') {
                    return res.status(410).send('Bulk Braki list replacement is disabled');
                }
                if (error) return res.status(500).send('Error saving orders');
                res.status(200).send('Orders saved');
            },
        );
    }

    function patchOrder(req, res) {
        let { tab, orderId, field, value, timestamp, clientId } = req.body;
        if (!tab || !orderId || !field) {
            return res.status(400).json({ error: 'Missing required parameters: tab, orderId, field' });
        }

        try {
            tab = sanitizeTabName(tab);
        } catch (error) {
            return res.status(400).json({ error: 'Invalid tab encoding' });
        }
        if (isBrakiTab(tab)) return rejectBrakiOrdersEndpoint(res);

        const clientIp = getClientIp(req);
        ordersDataService.patchOrder(
            {
                tab,
                orderId,
                field,
                value,
                timestamp,
                clientId,
                clientIp,
                modifiedBy: getModifiedBy(req, clientIp),
                modifiedById: getModifiedById(req),
            },
            (error, result) => {
                if (!error) return res.json(result);
                if (error.code === 'NO_ORDERS') {
                    return res.status(404).json({ error: 'No orders found for tab' });
                }
                if (error.code === 'NOT_FOUND') {
                    return res.status(404).json({ error: 'Order not found' });
                }
                if (error.code === 'CONFLICT') return res.status(409).json(error.payload);
                if (error.code === 'SAVE_UPDATE') {
                    return res.status(500).json({ error: 'Error saving update' });
                }
                res.status(500).json({ error: 'Database error' });
            },
        );
    }

    function deleteOrderItem(req, res) {
        let { tab, itemId } = req.params;
        if (!tab || !itemId) {
            return res.status(400).json({ error: 'Missing required parameters: tab, itemId' });
        }

        try {
            tab = sanitizeTabName(tab);
        } catch (error) {
            return res.status(400).json({ error: 'Invalid tab encoding' });
        }
        if (isBrakiTab(tab)) return rejectBrakiOrdersEndpoint(res);

        const clientIp = getClientIp(req);
        ordersDataService.deleteOrderItem(
            {
                tab,
                itemId,
                clientIp,
                modifiedBy: getModifiedBy(req, clientIp),
                sourceClientId: req.headers['x-client-id'] || req.query.clientId || null,
            },
            (error, result) => {
                if (!error) return res.json(result);
                if (error.code === 'NOT_FOUND') {
                    return res.status(404).json({ error: 'Order item not found' });
                }
                res.status(500).json({ error: 'Error deleting order item' });
            },
        );
    }

    return {
        deleteOrderItem,
        getOrders,
        patchOrder,
        saveOrders,
    };
}

module.exports = createOrdersDataController;
