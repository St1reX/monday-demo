const path = require('path');
const createQueuedJsonFile = require('../../../shared/storage/queued-json-file');

function createOrderLogsStore({ rootDir }) {
    const orderLogsFile = path.join(rootDir, 'data', 'order_logs.json');
    const orderLogs = [];
    const orderLogsStore = createQueuedJsonFile({
        filePath: orderLogsFile,
        defaultValue: [],
        normalize: (value) => {
            const logs = Array.isArray(value) ? value : value?.orderLogs;
            return Array.isArray(logs) ? logs.slice(-200) : [];
        },
        onError: console.error,
    });

    function saveOrderLogs() {
        try {
            orderLogsStore.set(orderLogs.slice(-200));
        } catch (error) {
            console.error('Error preparing order logs for save:', error);
        }
    }

    function loadOrderLogs() {
        orderLogsStore.ready
            .then((savedLogs) => {
                orderLogs.splice(0, orderLogs.length, ...savedLogs.slice(-200));
            })
            .catch((error) => {
                console.error('Error loading order logs:', error);
            });
    }

    return {
        loadOrderLogs,
        orderLogs,
        saveOrderLogs,
    };
}

module.exports = createOrderLogsStore;
