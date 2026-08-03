function sendResponse(res, promise) {
    promise
        .then((result) => res.json(result))
        .catch((error) => {
            if (error.details) {
                res.status(error.status || 500).json({ error: error.message, details: error.details });
                return;
            }
            res.status(error.status || 500).json({ error: error.message || 'Internal server error' });
        });
}

function createWarehouseOrdersController({ warehouseOrdersService }) {
    function getSessionUserId(req) {
        const userId = Number(req.session?.user?.id);
        return Number.isFinite(userId) && userId > 0 ? userId : null;
    }

    function getClientId(req) {
        return req.headers['x-client-id'] || req.query?.clientId || req.body?.clientId || null;
    }

    function listOrders(req, res) {
        sendResponse(res, warehouseOrdersService.listOrders({
            status: req.query.status,
            archived: req.query.archived,
        }));
    }

    function getOrder(req, res) {
        sendResponse(res, warehouseOrdersService.getOrder(req.params.id));
    }

    function getPublicOrder(req, res) {
        sendResponse(res, warehouseOrdersService.getPublicOrder(req.params.publicToken));
    }

    function listPallets(req, res) {
        sendResponse(res, warehouseOrdersService.listPallets(req.params.id));
    }

    function listPackages(req, res) {
        sendResponse(res, warehouseOrdersService.listPackages(req.params.id));
    }

    function createPackage(req, res) {
        sendResponse(
            res,
            warehouseOrdersService.createPackage({
                orderId: req.params.id,
                data: req.body,
                sourceClientId: getClientId(req),
            }),
        );
    }

    function updatePackage(req, res) {
        sendResponse(
            res,
            warehouseOrdersService.updatePackage({
                orderId: req.params.id,
                packageId: req.params.packageId,
                data: req.body,
                sourceClientId: getClientId(req),
            }),
        );
    }

    function deletePackage(req, res) {
        sendResponse(
            res,
            warehouseOrdersService.deletePackage({
                orderId: req.params.id,
                packageId: req.params.packageId,
                sourceClientId: getClientId(req),
            }),
        );
    }

    function finishPackage(req, res) {
        sendResponse(
            res,
            warehouseOrdersService.finishPackage({
                orderId: req.params.id,
                packageId: req.params.packageId,
                data: req.body || {},
                sourceClientId: getClientId(req),
            }),
        );
    }

    function addPackageItem(req, res) {
        sendResponse(
            res,
            warehouseOrdersService.addItemToPackage({
                orderId: req.params.id,
                packageId: req.params.packageId,
                itemId: req.body.itemId,
                sourceClientId: getClientId(req),
            }),
        );
    }

    function removePackageItem(req, res) {
        sendResponse(
            res,
            warehouseOrdersService.removeItemFromPackage({
                orderId: req.params.id,
                packageId: req.params.packageId,
                itemId: req.params.itemId,
                sourceClientId: getClientId(req),
            }),
        );
    }

    function generatePackageGlsLabel(req, res) {
        sendResponse(
            res,
            warehouseOrdersService.generatePackageGlsLabel({
                orderId: req.params.id,
                packageId: req.params.packageId,
                data: req.body,
                sourceClientId: getClientId(req),
            }),
        );
    }

    function printPackageLabel(req, res) {
        sendResponse(
            res,
            warehouseOrdersService.printPackageLabel({
                orderId: req.params.id,
                packageId: req.params.packageId,
                sourceClientId: getClientId(req),
            }),
        );
    }

    function createPallet(req, res) {
        sendResponse(
            res,
            warehouseOrdersService.createPallet({
                orderId: req.params.id,
                data: req.body,
                sourceClientId: getClientId(req),
            }),
        );
    }

    function deletePallet(req, res) {
        sendResponse(
            res,
            warehouseOrdersService.deletePallet({
                orderId: req.params.id,
                palletId: req.params.palletId,
                sourceClientId: getClientId(req),
            }),
        );
    }

    function updatePallet(req, res) {
        sendResponse(
            res,
            warehouseOrdersService.updatePallet({
                orderId: req.params.id,
                palletId: req.params.palletId,
                data: req.body,
                sourceClientId: getClientId(req),
            }),
        );
    }

    function assignPallet(req, res) {
        sendResponse(
            res,
            warehouseOrdersService.assignPalletToDepartmentOrder({
                orderId: req.params.id,
                palletId: req.params.palletId,
                targetOrderId: req.body.orderId,
                assignedById: getSessionUserId(req),
                sourceClientId: getClientId(req),
            }),
        );
    }

    function removePalletAssignment(req, res) {
        sendResponse(
            res,
            warehouseOrdersService.removePalletAssignment({
                orderId: req.params.id,
                palletId: req.params.palletId,
                targetOrderId: req.params.orderId,
                sourceClientId: getClientId(req),
            }),
        );
    }

    function addPalletItem(req, res) {
        sendResponse(
            res,
            warehouseOrdersService.addItemToPallet({
                orderId: req.params.id,
                palletId: req.params.palletId,
                itemId: req.body.itemId,
                sourceType: req.body.sourceType,
                timestamp: req.body.timestamp,
                sourceClientId: getClientId(req),
            }),
        );
    }

    function removePalletItem(req, res) {
        sendResponse(
            res,
            warehouseOrdersService.removeItemFromPallet({
                orderId: req.params.id,
                palletId: req.params.palletId,
                itemId: req.params.itemId,
                sourceType: req.body.sourceType,
                timestamp: req.body.timestamp,
                sourceClientId: getClientId(req),
            }),
        );
    }

    function deleteErrorItemFromOrder(req, res) {
        sendResponse(
            res,
            warehouseOrdersService.deleteErrorItemFromOrder({
                orderId: req.params.id,
                itemId: req.params.itemId,
                sourceClientId: getClientId(req),
            }),
        );
    }

    function sendErrorItemToDepartment(req, res) {
        sendResponse(
            res,
            warehouseOrdersService.sendErrorItemToDepartment({
                orderId: req.params.id,
                itemId: req.params.itemId,
                createIfMissing: req.body.createIfMissing,
                sourceClientId: getClientId(req),
            }),
        );
    }

    function addErrorItemToWarehousePallet(req, res) {
        sendResponse(
            res,
            warehouseOrdersService.addErrorItemToWarehousePallet({
                orderId: req.params.id,
                itemId: req.params.itemId,
                palletId: req.body.palletId,
                sourceClientId: getClientId(req),
            }),
        );
    }

    function validateItems(req, res) {
        sendResponse(res, warehouseOrdersService.validateItems(req.body));
    }

    function createOrder(req, res) {
        sendResponse(res, warehouseOrdersService.createOrder(req.body));
    }

    function updateItemStatus(req, res) {
        sendResponse(
            res,
            warehouseOrdersService.updateItemStatus({
                orderId: req.params.id,
                itemId: req.params.itemId,
                status: req.body.status,
                quantity: req.body.quantity,
                errorReason: req.body.errorReason,
                sourceClientId: getClientId(req),
            }),
        );
    }

    function updateOrderStatus(req, res) {
        sendResponse(
            res,
            warehouseOrdersService.updateOrderStatus({
                orderId: req.params.id,
                status: req.body.status,
                sourceClientId: getClientId(req),
            }),
        );
    }

    function finalizeNoPalletsForTransport(req, res) {
        sendResponse(
            res,
            warehouseOrdersService.finalizeNoPalletsForTransport({
                orderId: req.params.id,
                pallets: req.body.pallets,
                sourceClientId: getClientId(req),
            }),
        );
    }

    function finalizePalletsForTransport(req, res) {
        sendResponse(
            res,
            warehouseOrdersService.finalizePalletsForTransport({
                orderId: req.params.id,
                weights: req.body.weights ?? req.body.pallets ?? req.body,
                sourceClientId: getClientId(req),
            }),
        );
    }

    function archiveOrder(req, res) {
        sendResponse(
            res,
            warehouseOrdersService.archiveOrder({
                orderId: req.params.id,
                sourceClientId: getClientId(req),
            }),
        );
    }

    function restoreOrder(req, res) {
        sendResponse(
            res,
            warehouseOrdersService.restoreOrder({
                orderId: req.params.id,
                sourceClientId: getClientId(req),
            }),
        );
    }

    function getOrderStatuses(req, res) {
        sendResponse(res, warehouseOrdersService.getOrderStatuses());
    }

    function getItemStatuses(req, res) {
        sendResponse(res, warehouseOrdersService.getItemStatuses());
    }

    return {
        assignPallet,
        archiveOrder,
        addPackageItem,
        createOrder,
        createPackage,
        createPallet,
        deletePackage,
        deletePallet,
        finalizePalletsForTransport,
        finalizeNoPalletsForTransport,
        finishPackage,
        generatePackageGlsLabel,
        getItemStatuses,
        getOrder,
        getPublicOrder,
        getOrderStatuses,
        listPackages,
        listPallets,
        listOrders,
        printPackageLabel,
        addPalletItem,
        addErrorItemToWarehousePallet,
        removePackageItem,
        removePalletAssignment,
        removePalletItem,
        deleteErrorItemFromOrder,
        restoreOrder,
        sendErrorItemToDepartment,
        updatePallet,
        updatePackage,
        updateItemStatus,
        updateOrderStatus,
        validateItems,
    };
}

module.exports = createWarehouseOrdersController;
