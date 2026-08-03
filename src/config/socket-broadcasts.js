const createAnnouncementsBroadcast = require('../modules/admin/sockets/announcements-broadcast');
const createDepartmentsBroadcast = require('../modules/departments/sockets/departments-broadcast');
const createOrdersBroadcast = require('../modules/orders/sockets/orders-broadcast');
const createProjectsBroadcast = require('../modules/projects/sockets/projects-broadcast');
const createTicketsBroadcast = require('../modules/tickets/sockets/tickets-broadcast');
const createBrakiBroadcast = require('../modules/braki/sockets/braki-broadcast');
const createWarehouseBroadcast = require('../modules/warehouse/sockets/warehouse-broadcast');

function createDeferredSocketIoBroadcasts({ getIo }) {
    return {
        ordersBroadcast: createOrdersBroadcast({ getIo }),
    };
}

function createSocketIoBroadcasts({ io }) {
    return {
        announcementsBroadcast: createAnnouncementsBroadcast({ io }),
        brakiBroadcast: createBrakiBroadcast({ io }),
        departmentsBroadcast: createDepartmentsBroadcast({ io }),
        projectsBroadcast: createProjectsBroadcast({ io }),
        ticketsBroadcast: createTicketsBroadcast({ io }),
        warehouseBroadcast: createWarehouseBroadcast({ io }),
    };
}

module.exports = {
    createDeferredSocketIoBroadcasts,
    createSocketIoBroadcasts,
};
