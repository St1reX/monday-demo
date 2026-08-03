const {
    getProductAssigneeData,
    getProductAssigneeName,
} = require('../product-assignee.mapper');

function serviceError(status, message, cause) {
    const error = new Error(message);
    error.status = status;
    error.cause = cause;
    return error;
}

function createSKUAdminService({ db, getData, saveData, getNicknameByIp }) {
    const departmentShortcutMap = {
        P: 'progi',
        B: 'blotniki',
        S: 'ss',
        O: 'opaski',
    };

    function resolveDepartmentSlug(department) {
        const normalizedDepartment = String(department || 'progi').trim();
        const upperDepartment = normalizedDepartment.toUpperCase();
        return departmentShortcutMap[upperDepartment] || normalizedDepartment.toLowerCase();
    }

    async function getDepartment(departmentValue = 'progi') {
        const department = await db.prisma.department.findUnique({
            where: { slug: resolveDepartmentSlug(departmentValue) },
            select: { id: true },
        });
        if (!department) throw serviceError(404, 'Department not found');
        return department;
    }

    async function readDepartmentProducts(departmentValue = 'progi') {
        const department = await getDepartment(departmentValue);
        return db.prisma.product.findMany({
            where: { departmentId: department.id },
            include: { assignedTo: { select: { username: true } } },
            orderBy: { skuCode: 'asc' },
        });
    }

    async function getAssignmentsFromProducts(departmentValue = 'progi') {
        const products = await readDepartmentProducts(departmentValue);
        return products
            .map((item) => ({
                sku: item.skuCode,
                model: item.model,
                assignedTo: getProductAssigneeName(item),
            }))
            .filter((item) => item.assignedTo);
    }

    async function upsertDepartmentAssignment(departmentValue, sku, assignedTo) {
        const department = await getDepartment(departmentValue);
        const assignmentData = await getProductAssigneeData(db.prisma, assignedTo);
        await db.prisma.product.upsert({
            where: { skuCode: sku },
            create: {
                departmentId: department.id,
                skuCode: sku,
                model: '',
                dimension: '',
                ...assignmentData,
            },
            update: assignmentData,
        });
    }

    function updateProgiSKUAssignment(data, callback) {
        const sku = (data.sku || '').trim();
        const assignedTo = (data.assignedTo || '').trim();
        if (!sku) return callback(serviceError(400, 'SKU jest wymagany'));

        upsertDepartmentAssignment(data.dept || data.department, sku, assignedTo)
            .then(() => callback(null, { success: true }))
            .catch((error) => {
                console.error('Error updating SKU assignment:', error);
                callback(serviceError(500, 'Blad podczas zapisywania przypisania', error));
            });
    }

    function assignProduct(data, callback) {
        const sku = (data.sku || '').trim();
        const assignedTo = (data.assignedTo || '').trim();
        if (!sku) return callback(serviceError(400, 'SKU jest wymagany'));

        upsertDepartmentAssignment(data.dept || data.department, sku, assignedTo)
            .then(() => callback(null, { success: true }))
            .catch((error) => {
                console.error('Error in /admin/assign-product:', error);
                callback(serviceError(500, 'Blad podczas zapisywania', error));
            });
    }

    function getTasks(callback) {
        getData('tasks', null, (error, data) => {
            if (error) {
                console.error('Error fetching tasks:', error);
                return callback(serviceError(500, 'Database error', error));
            }
            callback(null, data);
        });
    }

    function saveTasks(data, clientIp, callback) {
        saveData('tasks', null, data, (error) => {
            if (error) {
                console.error('Error saving tasks:', error);
                return callback(serviceError(500, 'Database error', error));
            }
            callback(null, { success: true });
        }, clientIp);
    }

    function getSKUAssignments({ dept, department } = {}, callback) {
        getAssignmentsFromProducts(dept || department)
            .then((assignments) => callback(null, assignments))
            .catch((error) => {
                console.error('Error loading SKU assignments:', error);
                callback(serviceError(500, 'Blad podczas ladowania przypisan', error));
            });
    }

    async function getArchivedBrakiCreators() {
        const shortages = await db.prisma.brakiShortage.findMany({
            include: {
                product: { select: { model: true } },
            },
            orderBy: { updatedAt: 'desc' },
            take: 100,
        });

        return shortages
            .filter((shortage) => shortage.orderId || shortage.shortageId)
            .filter((shortage) => shortage.createdBy)
            .map((shortage) => ({
                orderName: shortage.product?.model || shortage.productName || 'Nieznane',
                orderType: shortage.isArchived ? 'Braki' : 'Braki (aktywne)',
                dateAdded:
                    shortage.timestamp ||
                    shortage.archivedAt?.toISOString?.() ||
                    shortage.updatedAt?.toISOString?.() ||
                    'Nieznana',
                creatorIp: shortage.createdBy,
                creatorNick: getNicknameByIp(shortage.createdBy) || shortage.createdBy,
            }));
    }

    async function getOrderCreators(callback) {
        try {
            const orders = await db.prisma.order.findMany({
                where: { type: 'standard' },
                select: {
                    name: true,
                    createdBy: true,
                    createdAt: true,
                },
                orderBy: { createdAt: 'desc' },
                take: 100,
            });
            const creators = orders
                .filter((order) => order.createdBy)
                .map((order) => ({
                    orderName: order.name || 'Nieznane',
                    orderType: 'Hurtowe',
                    dateAdded: order.createdAt?.toISOString?.() || 'Nieznana',
                    creatorIp: order.createdBy,
                    creatorNick: getNicknameByIp(order.createdBy) || order.createdBy,
                }));

            creators.push(...await getArchivedBrakiCreators());
            creators.sort((a, b) => new Date(b.dateAdded) - new Date(a.dateAdded));
            callback(null, creators.slice(0, 100));
        } catch (error) {
            console.error('Error getting order creators:', error);
            callback(serviceError(500, 'Blad pobierania danych tworcow', error));
        }
    }

    return {
        assignProduct,
        getSKUAssignments,
        getOrderCreators,
        getTasks,
        saveTasks,
        updateProgiSKUAssignment,
    };
}

module.exports = createSKUAdminService;
