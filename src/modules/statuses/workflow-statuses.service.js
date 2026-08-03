const {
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
} = require('../../shared/constants/statuses.constants');

const STATUS_SCOPE = Object.freeze({
    DEPARTMENT_ITEM: 'department_item',
    DEPARTMENT_ORDER: 'department_order',
    LASER: 'laser',
    PALLET: 'pallet',
    PRINT_JOB: 'print_job',
    PROJECT_TASK: 'project_task',
    SHORTAGE: 'shortage',
    TICKET: 'ticket',
    WAREHOUSE_PACKAGE: 'warehouse_package',
    WAREHOUSE_ORDER: 'warehouse_order',
    WAREHOUSE_ITEM: 'warehouse_item',
});

const STATUS_CODES_BY_SCOPE = Object.freeze({
    [STATUS_SCOPE.DEPARTMENT_ITEM]: Object.values(ORDER_ITEM_STATUS),
    [STATUS_SCOPE.DEPARTMENT_ORDER]: Object.values(DEPARTMENT_ORDER_STATUS),
    [STATUS_SCOPE.PALLET]: Object.values(PALLET_STATUS),
    [STATUS_SCOPE.PRINT_JOB]: Object.values(PRINT_JOB_STATUS),
    [STATUS_SCOPE.PROJECT_TASK]: Object.values(PROJECT_TASK_STATUS),
    [STATUS_SCOPE.SHORTAGE]: Object.values(SHORTAGE_STATUS),
    [STATUS_SCOPE.TICKET]: Object.values(TICKET_STATUS),
    [STATUS_SCOPE.WAREHOUSE_PACKAGE]: Object.values(WAREHOUSE_PACKAGE_STATUS),
    [STATUS_SCOPE.WAREHOUSE_ORDER]: Object.values(WAREHOUSE_ORDER_STATUS),
    [STATUS_SCOPE.WAREHOUSE_ITEM]: Object.values(WAREHOUSE_ORDER_ITEM_STATUS),
});

function normalizeStatusText(value) {
    return String(value || '').trim().toLowerCase();
}

function normalizeStatusCode(scope, value) {
    if (!value) return null;
    const rawValue = String(value).trim();
    const codes = STATUS_CODES_BY_SCOPE[scope] || [];
    if (codes.includes(rawValue)) return rawValue;
    const upperValue = rawValue.toUpperCase();
    if (!codes.length) return upperValue;
    return codes.includes(upperValue) ? upperValue : null;
}

function getStatusCode(record) {
    return record?.workflowStatus?.code || null;
}

function getStatusLabel(record) {
    return record?.workflowStatus?.label || '';
}

function serializeStatus(status) {
    return {
        id: status.id,
        code: status.code,
        value: status.label,
        name: status.label,
        label: status.label,
        color: status.color,
        icon: status.icon,
        sortOrder: status.sortOrder,
        isDefault: status.isDefault,
        isTerminal: status.isTerminal,
    };
}

function createWorkflowStatusesService({ db }) {
    async function findDepartmentId(departmentSlug) {
        const slug = String(departmentSlug || '').trim().toLowerCase();
        if (!slug) return null;

        const department = await db.prisma.department.findUnique({
            where: { slug },
            select: { id: true },
        });
        return department?.id || null;
    }

    async function listStatuses({ scope, departmentSlug } = {}) {
        const departmentId = await findDepartmentId(departmentSlug);
        if (departmentId) {
            const departmentStatuses = await db.prisma.workflowStatus.findMany({
                where: {
                    scope,
                    departmentId,
                    active: true,
                },
                orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
            });
            if (departmentStatuses.length) return departmentStatuses.map(serializeStatus);
        }

        const statuses = await db.prisma.workflowStatus.findMany({
            where: {
                scope,
                active: true,
                departmentId: null,
            },
            orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
        });
        return statuses.map(serializeStatus);
    }

    async function resolveStatus(tx, scope, value, { defaultCode = null, departmentSlug = null } = {}) {
        const rawValue = String(value || '').trim();
        const normalizedInput = normalizeStatusText(rawValue);
        const code = normalizeStatusCode(scope, rawValue) || defaultCode;
        if (!code && !normalizedInput) return null;

        const departmentId = await findDepartmentId(departmentSlug);
        const candidates = await tx.workflowStatus.findMany({
            where: {
                scope,
                active: true,
                OR: [
                    { departmentId: null },
                    ...(departmentId ? [{ departmentId }] : []),
                ],
            },
            orderBy: [
                { departmentId: 'desc' },
                { sortOrder: 'asc' },
                { id: 'asc' },
            ],
            select: { id: true, code: true, label: true, color: true, icon: true, isTerminal: true },
        });

        const status = candidates.find((candidate) => {
            if (code && candidate.code === code) return true;
            return normalizedInput && normalizeStatusText(candidate.label) === normalizedInput;
        });

        if (!status) {
            const error = new Error(`Workflow status not found: ${scope}/${rawValue || code}`);
            error.status = 400;
            throw error;
        }
        return status;
    }

    async function resolveStatusId(tx, scope, value, options = {}) {
        const status = await resolveStatus(tx, scope, value, options);
        return status?.id || null;
    }

    return {
        listStatuses,
        resolveStatus,
        resolveStatusId,
    };
}

module.exports = {
    STATUS_SCOPE,
    createWorkflowStatusesService,
    getStatusCode,
    getStatusLabel,
    normalizeStatusCode,
    serializeStatus,
};
