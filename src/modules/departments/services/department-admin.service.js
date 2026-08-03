function serviceError(message, cause) {
    const error = new Error(message);
    error.cause = cause;
    return error;
}

function createDepartmentAdminService({ db }) {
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

    async function getDepartment(department = 'progi') {
        return db.prisma.department.findUnique({
            where: { slug: resolveDepartmentSlug(department) },
            select: { id: true },
        });
    }

    function updateSKUDimension({ sku, dimension, dept }, callback) {
        getDepartment(dept)
            .then(async (department) => {
                if (!department) return null;
                const product = await db.prisma.product.findUnique({
                    where: { skuCode: sku },
                    select: { id: true, dimension: true },
                });
                if (!product || (product.dimension && product.dimension.trim() !== '')) return null;
                await db.prisma.product.update({
                    where: { id: product.id },
                    data: { dimension },
                });
                return product;
            })
            .then((product) => {
                if (product) return callback(null, { status: 200, body: { success: true } });
                callback(null, {
                    status: 200,
                    body: { success: false, message: 'Product not found or dimension already exists' },
                });
            })
            .catch((error) => {
                console.error('Error updating SKU dimension:', error);
                callback(serviceError('Failed to update SKU dimension', error));
            });
    }

    return {
        updateSKUDimension,
    };
}

module.exports = createDepartmentAdminService;
