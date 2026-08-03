const PRODUCT_DEPARTMENTS = new Set(['progi', 'blotniki', 'ss', 'opaski']);

function createOrderChatController({ db, orderChatManager }) {
    async function getUnreadCounts(req, res) {
        try {
            res.json(await orderChatManager.getUnreadPresenceByOrder());
        } catch (error) {
            console.error('Error getting unread counts:', error);
            res.json({});
        }
    }

    function getChatOrders(req, res) {
        const { department, type } = req.query;

        if (!department || !type) {
            return res.status(400).json({ error: 'Missing department or type parameter' });
        }

        if (!PRODUCT_DEPARTMENTS.has(department) || !['hurt', 'braki'].includes(type)) {
            return res.status(400).json({ error: 'Invalid department or type' });
        }

        fetchOrderData({ department, type }, (err, data) => {
            if (err) {
                console.error('Error fetching orders:', err.message);
                return res.status(500).json({ error: 'Database error' });
            }

            const orders = (data || [])
                .slice(0, 50)
                .map((order) => mapChatOrder(order, department, type))
                .filter((order) => order.id);

            res.json(orders);
        });
    }

    function fetchOrderData({ department, type }, callback) {
        if (type === 'hurt') {
            db.prisma.order.findMany({
                where: {
                    isArchived: false,
                    type: 'standard',
                    department: { slug: department },
                },
                select: { legacyId: true, name: true, company: true, updatedAt: true },
                orderBy: { updatedAt: 'desc' },
                take: 50,
            }).then((orders) => callback(null, orders))
                .catch(callback);
            return;
        }

        db.prisma.brakiShortage.findMany({
            where: {
                isArchived: false,
                department: { slug: department },
            },
            include: {
                product: { select: { model: true, skuCode: true } },
            },
            orderBy: { updatedAt: 'desc' },
            take: 50,
        }).then((shortages) => callback(null, shortages))
            .catch(callback);
    }

    function mapChatOrder(order, department, type) {
        return {
            id: order.legacyId || order.shortageId || order.orderId || order.id,
            name:
                order.name ||
                order.product?.model ||
                order.productName ||
                `Zamowienie ${order.id || 'N/A'}`,
            customer: order.company || '',
            department,
            type,
        };
    }

    return {
        getChatOrders,
        getUnreadCounts,
    };
}

module.exports = createOrderChatController;
