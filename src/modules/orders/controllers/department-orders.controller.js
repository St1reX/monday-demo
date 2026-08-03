function getClientIp(req) {
    const clientIp = req.ip || req.connection.remoteAddress || req.socket.remoteAddress || 'unknown';
    return clientIp.replace('::ffff:', '');
}

function getRequestDepartment(req) {
    return req.query?.department || req.query?.dept || req.body?.department || req.body?.dept || 'progi';
}

function getSourceClientId(req) {
    return req.headers['x-client-id'] || req.query?.clientId || req.body?.clientId || null;
}

function getRequestStatus(req) {
    return req.query?.status || req.body?.status || null;
}

function createDepartmentOrdersController({ departmentOrdersService }) {
    function getOrdersList(req, res) {
        departmentOrdersService.getOrdersList(
            {
                department: getRequestDepartment(req),
                status: getRequestStatus(req),
            },
            (error, ordersList) => {
                if (error) res.status(500).send('Error fetching orders list');
                else res.json(ordersList);
            },
        );
    }

    function saveOrdersList(req, res) {
        departmentOrdersService.saveOrdersList(
            req.body,
            getClientIp(req),
            {
                department: getRequestDepartment(req),
                sourceClientId: getSourceClientId(req),
                status: getRequestStatus(req),
            },
            (error) => {
                if (error) res.status(500).send('Error saving orders list');
                else res.status(200).send('Orders list saved');
            },
        );
    }

    function moveOrderDepartment(req, res) {
        departmentOrdersService.moveOrderDepartment(
            {
                orderId: req.params.id,
                fromDepartment: req.query?.department || req.query?.dept || req.body?.fromDepartment,
                toDepartment: req.body?.toDepartment,
            },
            (error, result) => {
                if (!error) return res.json(result);
                if (error.code === 'INVALID_INPUT' || error.code === 'SAME_DEPARTMENT') {
                    return res.status(400).json({ error: error.message });
                }
                if (error.code === 'NOT_FOUND') return res.status(404).json({ error: 'Order not found' });
                res.status(500).json({ error: 'Error moving order department' });
            },
        );
    }

    function markReadyForWarehouse(req, res) {
        departmentOrdersService.markReadyForWarehouse(
            {
                orderId: req.params.id,
                department: req.query?.department || req.query?.dept || req.body?.department || req.body?.dept,
            },
            (error, result) => {
                if (!error) return res.json(result);
                if (error.code === 'INVALID_INPUT') return res.status(400).json({ error: error.message });
                if (error.code === 'NOT_FOUND') return res.status(404).json({ error: 'Order not found' });
                if (error.code === 'NOT_READY') {
                    return res.status(409).json({
                        error: 'Order is not ready for warehouse',
                        details: error.details || [],
                        unassignedItems: error.unassignedItems || [],
                        pallets: error.pallets || [],
                    });
                }
                res.status(500).json({ error: 'Error marking order ready for warehouse' });
            },
        );
    }

    function deleteOrderFromSystem(req, res) {
        departmentOrdersService.deleteOrderFromSystem(
            {
                orderId: req.params.id,
                department: req.query?.department || req.query?.dept || req.body?.department || req.body?.dept,
            },
            (error, result) => {
                if (!error) return res.json(result);
                if (error.code === 'INVALID_INPUT') return res.status(400).json({ error: error.message });
                if (error.code === 'NOT_FOUND') return res.status(404).json({ error: 'Order not found' });
                res.status(500).json({ error: 'Error deleting order from system' });
            },
        );
    }

    return {
        deleteOrderFromSystem,
        getOrdersList,
        markReadyForWarehouse,
        moveOrderDepartment,
        saveOrdersList,
    };
}

module.exports = createDepartmentOrdersController;
