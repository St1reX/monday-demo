function createAdminChatController({ chatManager }) {
    function getReadPosition(req, res) {
        const ip = req.params.ip;
        const lastReadTimestamp = 0;
        res.json({ ip, lastReadTimestamp });
    }

    async function getGroups(req, res) {
        try {
            res.json(await chatManager.getAllGroups());
        } catch (error) {
            console.error('[Admin] Get groups error:', error);
            res.status(500).json({ error: 'Błąd pobierania grup' });
        }
    }

    async function createGroup(req, res) {
        const { name, members } = req.body;

        if (!name || !members || members.length < 2) {
            return res.status(400).json({ error: 'Nazwa i co najmniej 2 członków są wymagani' });
        }

        try {
            const newGroup = await chatManager.createGroup(name, members, 'admin');
            res.json({ success: true, group: newGroup });
        } catch (error) {
            console.error('[Admin] Create group error:', error);
            res.status(500).json({ error: 'Błąd tworzenia grupy' });
        }
    }

    async function updateGroup(req, res) {
        const { name, members } = req.body;

        try {
            const success = await chatManager.updateGroup(req.params.id, name, members);
            res.json({ success });
        } catch (error) {
            console.error('[Admin] Update group error:', error);
            res.status(500).json({ error: 'Błąd aktualizacji grupy' });
        }
    }

    async function deleteGroup(req, res) {
        try {
            const success = await chatManager.deleteGroup(req.params.id);
            res.json({ success });
        } catch (error) {
            console.error('[Admin] Delete group error:', error);
            res.status(500).json({ error: 'Błąd usuwania grupy' });
        }
    }

    async function getHistory(req, res) {
        try {
            const history = await chatManager.getHistoryForAdmin(req.params.type, req.params.id);
            res.json(history);
        } catch (error) {
            console.error('[Admin] Get history error:', error);
            res.status(500).json({ error: 'Błąd pobierania historii' });
        }
    }

    async function clearHistory(req, res) {
        const { type, id } = req.params;

        if (!['group', 'private'].includes(type)) {
            return res.status(400).json({ error: 'Nieprawidłowy typ czatu' });
        }

        try {
            const success = await chatManager.clearHistory(type, id);
            if (success) {
                res.json({ success: true, message: 'Historia wyczyszczona' });
            } else {
                res.status(400).json({ error: 'Nie udało się wyczyścić historii' });
            }
        } catch (error) {
            console.error('[Admin] Clear history error:', error);
            res.status(500).json({ error: 'Błąd czyszczenia historii' });
        }
    }

    return {
        clearHistory,
        createGroup,
        deleteGroup,
        getGroups,
        getHistory,
        getReadPosition,
        updateGroup,
    };
}

module.exports = createAdminChatController;
