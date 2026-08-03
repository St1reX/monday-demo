const {
    STATUS_SCOPE,
    createWorkflowStatusesService,
} = require('../../statuses/workflow-statuses.service');

const DEFAULT_DEPARTMENT = 'progi';

function serviceError(message, cause, status) {
    const error = new Error(message);
    error.cause = cause;
    error.status = status;
    return error;
}

function normalizeDepartmentSlug(value) {
    return String(value || DEFAULT_DEPARTMENT).trim().toLowerCase() || DEFAULT_DEPARTMENT;
}

function formatDateKey(value) {
    if (!value) return null;
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return null;
    return date.toISOString().slice(0, 10);
}

function toWorkDate(value) {
    const normalized = String(value || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(normalized)) return null;
    return new Date(`${normalized}T00:00:00.000Z`);
}

function createDepartmentConfigService({ db }) {
    const workflowStatusesService = createWorkflowStatusesService({ db });

    function listDepartments(callback) {
        db.prisma.department.findMany({
            where: { active: 1 },
            select: { id: true, slug: true, name: true, shortcut: true },
            orderBy: [{ name: 'asc' }, { slug: 'asc' }],
        }).then((departments) => {
            callback(null, departments.map((department) => ({
                id: department.slug,
                dbId: department.id,
                slug: department.slug,
                name: department.name,
                label: department.name,
                shortcut: department.shortcut || '',
            })));
        }).catch((error) => {
            console.error('Error fetching departments:', error);
            callback(serviceError('Database error', error));
        });
    }

    async function findDepartment(slug) {
        const departmentSlug = normalizeDepartmentSlug(slug);
        const department = await db.prisma.department.findUnique({
            where: { slug: departmentSlug },
            select: { id: true, slug: true },
        });
        if (!department) throw serviceError(`Department not found: ${departmentSlug}`, null, 404);
        return department;
    }

    function getStatuses({ departmentSlug = DEFAULT_DEPARTMENT, type = 'order-items' } = {}, callback) {
        const normalizedType = String(type || 'order-items').trim();
        if (normalizedType === 'shortages') {
            workflowStatusesService
                .listStatuses({ scope: STATUS_SCOPE.SHORTAGE, departmentSlug: normalizeDepartmentSlug(departmentSlug) })
                .then((statuses) => callback(null, statuses))
                .catch((error) => callback(error.status ? error : serviceError('Database error', error)));
            return;
        }

        if (normalizedType === 'orders') {
            callback(null, []);
            return;
        }

        const scope = STATUS_SCOPE.DEPARTMENT_ITEM;

        workflowStatusesService
            .listStatuses({ scope, departmentSlug: normalizeDepartmentSlug(departmentSlug) })
            .then((statuses) => callback(null, statuses))
            .catch((error) => callback(error.status ? error : serviceError('Database error', error)));
    }

    function getProductionSchedule(departmentSlug, callback) {
        findDepartment(departmentSlug)
            .then((department) =>
                db.prisma.productionScheduleEntry.findMany({
                    where: { departmentId: department.id },
                    orderBy: [
                        { workDate: 'asc' },
                        { sortOrder: 'asc' },
                        { machineName: 'asc' },
                        { id: 'asc' },
                    ],
                }),
            )
            .then((entries) => {
                const schedule = {};

                entries.forEach((entry) => {
                    const dateKey = formatDateKey(entry.workDate);
                    if (!dateKey) return;
                    if (!schedule[dateKey]) schedule[dateKey] = [];
                    schedule[dateKey].push({
                        machine: entry.machineName,
                        time: entry.sortOrder,
                        person: entry.personName,
                    });
                });

                callback(null, schedule);
            })
            .catch((error) => callback(error.status ? error : serviceError('Database error', error)));
    }

    function saveProductionSchedule(departmentSlug, schedule, callback) {
        findDepartment(departmentSlug)
            .then((department) => {
                const entries = [];

                Object.entries(schedule && typeof schedule === 'object' ? schedule : {}).forEach(
                    ([dateKey, dayData]) => {
                        const workDate = toWorkDate(dateKey);
                        if (!workDate) return;

                        normalizeScheduleDay(dayData).forEach((entry) => {
                            entries.push({
                                departmentId: department.id,
                                workDate,
                                machineName: entry.machine,
                                personName: entry.person,
                                sortOrder: entry.time,
                            });
                        });
                    },
                );

                return db.prisma.$transaction([
                    db.prisma.productionScheduleEntry.deleteMany({
                        where: { departmentId: department.id },
                    }),
                    ...(entries.length
                        ? [db.prisma.productionScheduleEntry.createMany({ data: entries })]
                        : []),
                ]);
            })
            .then(() => callback(null, { success: true }))
            .catch((error) => callback(error.status ? error : serviceError('Database error', error)));
    }

    return {
        getProductionSchedule,
        getStatuses,
        listDepartments,
        saveProductionSchedule,
    };
}

function normalizeScheduleDay(dayData) {
    if (!dayData || typeof dayData !== 'object') return [];

    const rawEntries = Array.isArray(dayData)
        ? dayData
        : Object.entries(dayData).flatMap(([machine, persons]) =>
              (Array.isArray(persons) ? persons : []).map((person, index) => ({
                  machine,
                  person,
                  time: index,
              })),
          );

    return rawEntries
        .map((entry) => ({
            machine: String(entry?.machine || entry?.machineName || '').trim(),
            person: String(entry?.person || entry?.personName || entry?.workers || '').trim(),
            time: normalizeScheduleTime(entry?.time),
        }))
        .filter((entry) => entry.machine && entry.person)
        .sort((left, right) => left.time - right.time);
}

function normalizeScheduleTime(value) {
    if (Number.isInteger(value)) return value;

    const normalized = String(value || '').trim();
    const match = normalized.match(/^(\d{1,2}):(\d{2})$/);
    if (!match) return 1439;

    const hours = Number(match[1]);
    const minutes = Number(match[2]);
    if (hours > 23 || minutes > 59) return 1439;
    return hours * 60 + minutes;
}

module.exports = createDepartmentConfigService;
