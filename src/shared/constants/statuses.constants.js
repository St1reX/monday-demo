const ORDER_ITEM_STATUS = Object.freeze({
    CUT: 'CUT',
    SHEETS: 'SHEETS',
    IN_PROGRESS: 'IN_PROGRESS',
    CUTTING_IN_PROGRESS: 'CUTTING_IN_PROGRESS',
    BANDS_GUILLOTINE_CUT: 'BANDS_GUILLOTINE_CUT',
    MOUNTING_PLATES_GUILLOTINE_CUT: 'MOUNTING_PLATES_GUILLOTINE_CUT',
    BANDS_LASKOWA_LASER_CUTTING: 'BANDS_LASKOWA_LASER_CUTTING',
    MOUNTING_PLATES_LASKOWA_LASER_CUTTING: 'MOUNTING_PLATES_LASKOWA_LASER_CUTTING',
    PIPE_SAW_CUTTING: 'PIPE_SAW_CUTTING',
    ROD_CUTTING: 'ROD_CUTTING',
    THREADED_ROD_CUTTING: 'THREADED_ROD_CUTTING',
    INITIAL_BENDING: 'INITIAL_BENDING',
    FINAL_BENDING: 'FINAL_BENDING',
    FLATTENING_PRESSING: 'FLATTENING_PRESSING',
    MOUNTING_PLATES_BENDING: 'MOUNTING_PLATES_BENDING',
    BAND_ROLLING: 'BAND_ROLLING',
    BAND_PRESSING: 'BAND_PRESSING',
    MOUNTING_PLATES_PRESSING: 'MOUNTING_PLATES_PRESSING',
    MANUAL_WOODEN_DIE_PROFILING: 'MANUAL_WOODEN_DIE_PROFILING',
    ARC_PROFILING: 'ARC_PROFILING',
    MANDREL_BENDING: 'MANDREL_BENDING',
    HOLE_PRESSING: 'HOLE_PRESSING',
    BAND_RESISTANCE_WELDING: 'BAND_RESISTANCE_WELDING',
    MOUNTING_PLATES_RESISTANCE_WELDING: 'MOUNTING_PLATES_RESISTANCE_WELDING',
    RIVET_NUT_RIVETING: 'RIVET_NUT_RIVETING',
    SCREW_RESISTANCE_WELDING: 'SCREW_RESISTANCE_WELDING',
    BAND_WELDING: 'BAND_WELDING',
    PRESSED: 'PRESSED',
    PRESSING_IN_PROGRESS: 'PRESSING_IN_PROGRESS',
    WELDING_TODO: 'WELDING_TODO',
    PACKED: 'PACKED',
    READY_KAMIONKA: 'READY_KAMIONKA',
    READY_LASKOWA: 'READY_LASKOWA',
    READY_GROSZEK: 'READY_GROSZEK',
    LASER_CUT: 'LASER_CUT',
    DONE: 'DONE',
});

const WAREHOUSE_ORDER_STATUS = Object.freeze({
    NEW: 'NEW',
    WAITING_FOR_LABELS: 'WAITING_FOR_LABELS',
    PROBLEM: 'PROBLEM',
    READY_FOR_COLLECTION: 'READY_FOR_COLLECTION',
    COLLECTING: 'COLLECTING',
    IN_PRODUCTION_SHORTAGES: 'IN_PRODUCTION_SHORTAGES',
    WAITING_FOR_TRANSPORT: 'WAITING_FOR_TRANSPORT',
    SHIPPED: 'SHIPPED',
});

const WAREHOUSE_ORDER_TYPE = Object.freeze({
    BULK: 'BULK',
    SMALL: 'SMALL',
});

const WAREHOUSE_ORDER_ITEM_STATUS = Object.freeze({
    NOT_COLLECTED: 'NOT_COLLECTED',
    COLLECTED: 'COLLECTED',
    IN_PRODUCTION: 'IN_PRODUCTION',
    PRODUCTION_READY: 'PRODUCTION_READY',
    ERROR: 'ERROR',
});

const PALLET_STATUS = Object.freeze({
    IN_PROGRESS: 'in_progress',
    WAITING_FOR_DRIVER_PICKUP: 'waiting_for_driver_pickup',
    PICKED_UP_BY_DRIVER: 'picked_up_by_driver',
    DELIVERED_BY_DRIVER: 'delivered_by_driver',
});

const WAREHOUSE_PACKAGE_STATUS = Object.freeze({
    NOT_READY: 'NOT_READY',
    READY: 'READY',
});

const DEPARTMENT_ORDER_STATUS = Object.freeze({
    ACTIVE: 'ACTIVE',
    SENT_TO_WAREHOUSE: 'SENT_TO_WAREHOUSE',
});

const SHORTAGE_STATUS = Object.freeze({
    TODO: 'TODO',
    PROMISED: 'PROMISED',
    CUT: 'CUT',
    DONE: 'DONE',
    ARCHIVED: 'ARCHIVED',
});

const PRINT_JOB_STATUS = Object.freeze({
    PENDING: 'PENDING',
    CLAIMED: 'CLAIMED',
    COMPLETED: 'COMPLETED',
    FAILED: 'FAILED',
});

const PROJECT_TASK_STATUS = Object.freeze({
    TODO: 'todo',
    IN_PROGRESS: 'inprogress',
    DONE: 'done',
    BLOCKED: 'blocked',
});

const TICKET_STATUS = Object.freeze({
    NEW: 'Nowe',
    IN_PROGRESS: 'W trakcie',
    RESOLVED: 'Rozwiązane',
    CLOSED: 'Zamknięte',
});

function normalizeCode(value, codes, fallback = null) {
    const rawValue = String(value || '').trim();
    if (!rawValue) return fallback;

    if (codes.includes(rawValue)) return rawValue;
    const upperValue = rawValue.toUpperCase();
    return codes.includes(upperValue) ? upperValue : fallback;
}

function toOrderItemStatusCode(value, fallback = null) {
    return normalizeCode(value, Object.values(ORDER_ITEM_STATUS), fallback);
}

function toWarehouseOrderStatusCode(value, fallback = null) {
    return normalizeCode(value, Object.values(WAREHOUSE_ORDER_STATUS), fallback);
}

function toWarehouseOrderItemStatusCode(value, fallback = null) {
    return normalizeCode(value, Object.values(WAREHOUSE_ORDER_ITEM_STATUS), fallback);
}

function toShortageStatusCode(value, fallback = null) {
    return normalizeCode(value, Object.values(SHORTAGE_STATUS), fallback);
}

function toPrintJobStatusCode(value, fallback = null) {
    return normalizeCode(value, Object.values(PRINT_JOB_STATUS), fallback);
}

function toProjectTaskStatusCode(value, fallback = null) {
    return normalizeCode(value, Object.values(PROJECT_TASK_STATUS), fallback);
}

function toTicketStatusCode(value, fallback = null) {
    return normalizeCode(value, Object.values(TICKET_STATUS), fallback);
}

module.exports = {
    DEPARTMENT_ORDER_STATUS,
    ORDER_ITEM_STATUS,
    PALLET_STATUS,
    PRINT_JOB_STATUS,
    PROJECT_TASK_STATUS,
    SHORTAGE_STATUS,
    TICKET_STATUS,
    WAREHOUSE_PACKAGE_STATUS,
    WAREHOUSE_ORDER_ITEM_STATUS,
    WAREHOUSE_ORDER_STATUS,
    WAREHOUSE_ORDER_TYPE,
    toOrderItemStatusCode,
    toPrintJobStatusCode,
    toProjectTaskStatusCode,
    toShortageStatusCode,
    toTicketStatusCode,
    toWarehouseOrderItemStatusCode,
    toWarehouseOrderStatusCode,
};
