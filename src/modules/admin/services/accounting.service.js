function serviceError(status, message, cause) {
    const error = new Error(message);
    error.status = status;
    error.cause = cause;
    return error;
}

function createAccountingService({ db }) {
    const { accountingEntry } = db.prisma;

    function toAccountingResponse(row) {
        return {
            id: row.id,
            date: row.date,
            type: row.type,
            amount: row.amount,
            from: row.fromWho,
            for: row.forWhat,
            document: row.document,
            created_at: row.createdAt,
        };
    }

    function getAccountingData(callback) {
        accountingEntry.findMany({
            orderBy: { date: 'desc' },
        }).then((rows) => {
            callback(null, rows.map(toAccountingResponse));
        }).catch((error) => {
            console.error('Error fetching accounting data:', error.message);
            callback(serviceError(500, 'Błąd pobierania danych rozliczeniowych', error));
        });
    }

    function createAccountingEntry(data, callback) {
        const { date, type, amount, from, for: forWhat, document } = data;
        if (!date || !type || !amount || !from || !forWhat) {
            return callback(serviceError(400, 'Wszystkie pola są wymagane'));
        }

        accountingEntry.create({
            data: {
                date,
                type,
                amount: Number(amount),
                fromWho: from,
                forWhat,
                document: document || 'brak',
                createdAt: new Date().toISOString(),
            },
            select: { id: true },
        }).then((entry) => {
            callback(null, { success: true, id: entry.id });
        }).catch((error) => {
            console.error('Error adding accounting entry:', error.message);
            callback(serviceError(500, 'Błąd dodawania wpisu rozliczeniowego', error));
        });
    }

    function deleteAccountingEntry(id, callback) {
        accountingEntry.deleteMany({
            where: { id: Number(id) },
        }).then(() => {
            callback(null, { success: true });
        }).catch((error) => {
            console.error('Error deleting accounting entry:', error.message);
            callback(serviceError(500, 'Błąd usuwania wpisu rozliczeniowego', error));
        });
    }

    return { createAccountingEntry, deleteAccountingEntry, getAccountingData };
}

module.exports = createAccountingService;
