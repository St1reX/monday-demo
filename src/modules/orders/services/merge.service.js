const createRelationalOrdersService = require('./relational-orders.service');

const DEPARTMENTS = [
    { name: 'progi' },
];

function createMergeService({ db }) {
    const relationalOrdersService = createRelationalOrdersService({ db });

    async function loadDepartmentTabs(department) {
        if (department.name === 'progi') {
            const headers = await relationalOrdersService.listHeaders({ isArchived: false });
            return headers.map((order) => ({
                id: order.id,
                name: order.name || order.id || 'Nienazwane',
            }));
        }

        return [];
    }

    async function listDepartments() {
        const result = [];

        for (const department of DEPARTMENTS) {
            const tabs = await loadDepartmentTabs(department);
            result.push({ name: department.name, tabs });
        }

        return result;
    }

    async function listTabs(departmentName) {
        const department = DEPARTMENTS.find((item) => item.name === departmentName);
        if (!department) return null;

        return {
            name: department.name,
            tabs: await loadDepartmentTabs(department),
        };
    }

    function getPalletProducts(tab, palletName, callback) {
        relationalOrdersService
            .getOrderItems(tab)
            .then((orders) => {
                const products = (orders || []).filter((order) => order.Paleta === palletName);
                callback(null, products);
            })
            .catch(callback);
    }

    return {
        getPalletProducts,
        listDepartments,
        listTabs,
    };
}

module.exports = createMergeService;
