function createMetadataService({
    db,
    ordersBroadcast,
}) {
    function parseDate(value) {
        if (!value) return null;
        const date = new Date(value);
        return Number.isNaN(date.getTime()) ? null : date;
    }

    function toDateInputValue(value) {
        if (!value) return '';
        if (value instanceof Date) return value.toISOString().slice(0, 10);
        return String(value).slice(0, 10);
    }

    function findOrder(tab) {
        return db.prisma.order.findFirst({
            where: {
                legacyId: String(tab),
                type: 'standard',
            },
            orderBy: [{ isArchived: 'asc' }, { id: 'desc' }],
            select: { id: true, dateFrom: true, dateTo: true },
        });
    }

    function getDates(tab, callback) {
        findOrder(tab)
            .then((row) => callback(
                null,
                row
                    ? {
                        dateFrom: toDateInputValue(row.dateFrom),
                        dateTo: toDateInputValue(row.dateTo),
                    }
                    : undefined,
            ))
            .catch(callback);
    }

    function saveDates(tab, dateFrom, dateTo, callback) {
        const finish = (error) => {
            if (!error) {
                ordersBroadcast.broadcastMessage({
                    type: 'date_updated',
                    tab,
                    dateFrom,
                    dateTo,
                });
            }
            callback(error);
        };

        findOrder(tab)
            .then((row) => {
                if (!row) return null;
                return db.prisma.order.update({
                    where: { id: row.id },
                    data: {
                        dateFrom: parseDate(dateFrom),
                        dateTo: parseDate(dateTo),
                    },
                });
            })
            .then(() => finish(null))
            .catch(finish);
    }

    function deleteDates(tab, callback) {
        findOrder(tab)
            .then((row) => {
                if (!row) return null;
                return db.prisma.order.update({
                    where: { id: row.id },
                    data: { dateFrom: null, dateTo: null },
                });
            })
            .then(() => callback(null))
            .catch(callback);
    }

    return {
        deleteDates,
        getDates,
        saveDates,
    };
}

module.exports = createMetadataService;
