function createMergeController({ mergeService }) {
    async function listDepartments(req, res) {
        try {
            const departments = await mergeService.listDepartments();
            res.json({ depts: departments });
        } catch (error) {
            console.error('Error in /api/merge/list-departments:', error);
            res.status(500).json({ error: 'Błąd serwera' });
        }
    }

    async function listTabs(req, res) {
        const { dept: departmentName } = req.query;
        if (!departmentName) return res.status(400).json({ error: 'Brak parametru dept' });

        try {
            const department = await mergeService.listTabs(departmentName);
            if (!department) {
                return res.status(404).json({ error: 'Nieznany dział' });
            }

            res.json(department);
        } catch (error) {
            console.error(`Error in /api/merge / list - tabs for ${departmentName}: `, error);
            res.status(500).json({ error: 'Błąd serwera' });
        }
    }

    function getPalletProducts(req, res) {
        const { dept, tab, palletName } = req.query;

        if (!dept || !tab || !palletName) {
            return res.status(400).json({ error: 'Brakujące parametry: dept, tab, palletName' });
        }

        mergeService.getPalletProducts(tab, palletName, (error, products) => {
            if (error) {
                console.error('Error fetching orders for merge:', error);
                return res.status(500).json({ error: 'Database error' });
            }

            res.json({ products });
        });
    }

    return {
        getPalletProducts,
        listDepartments,
        listTabs,
    };
}

module.exports = createMergeController;
