const { broadcastToPages } = require('../../../shared/sockets/broadcast-helpers');

const LASER_UPDATE_PAGES = [
    'auth-widget',
];

function createDepartmentsBroadcast({ io }) {
    function broadcastLaserMessage(message) {
        broadcastToPages(io, LASER_UPDATE_PAGES, 'laser_update', message);
    }

    function broadcastLaserUpdate(department) {
        broadcastLaserMessage({ type: 'data_refresh', dept: department });
    }

    return {
        broadcastLaserMessage,
        broadcastLaserUpdate,
    };
}

module.exports = createDepartmentsBroadcast;
