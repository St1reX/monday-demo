function createOrderChangeLogger({ getNicknameByIp, orderLogs, saveOrderLogs }) {
    function logOrderChange(ip, action, orderDetails = '', page = '') {
        const nickname = getNicknameByIp(ip);
        const logEntry = {
            time: new Date().toLocaleString(),
            action: action + (orderDetails ? ` - ${orderDetails} ` : ''),
            ip: ip,
            nickname: nickname,
            page: page,
        };
        orderLogs.push(logEntry);
        if (orderLogs.length > 200) {
            orderLogs.shift();
        }
        saveOrderLogs();
    }

    function detectOrderChanges(oldData, newData) {
        const changes = [];

        const sizeDiff = Math.abs(newData.length - oldData.length);
        if (sizeDiff > 5) {
            return changes;
        }

        const newOrders = newData.filter(
            (newOrder) => !oldData.some((oldOrder) => oldOrder.id === newOrder.id),
        );
        if (newOrders.length <= 3) {
            newOrders.forEach((order) => {
                const creatorInfo = order.createdByNick
                    ? ` (dodane przez: ${order.createdByNick})`
                    : '';
                changes.push(
                    `Dodano nowe zamówienie: ${order.Model || order.Nazwa || 'Nieznane'}${creatorInfo} `,
                );
            });
        }

        const removedOrders = oldData.filter(
            (oldOrder) => !newData.some((newOrder) => newOrder.id === oldOrder.id),
        );
        if (removedOrders.length <= 3) {
            removedOrders.forEach((order) => {
                changes.push(`Usunięto zamówienie: ${order.Model || order.Nazwa || 'Nieznane'} `);
            });
        }

        let modifiedCount = 0;
        newData.forEach((newOrder) => {
            const oldOrder = oldData.find((o) => o.id === newOrder.id);
            if (oldOrder) {
                const orderName = newOrder.Model || newOrder.Nazwa || 'Nieznane';
                let hasRealChanges = false;

                if (oldOrder.Status !== newOrder.Status) {
                    changes.push(
                        `Zmieniono status zamówienia "${orderName}": ${oldOrder.Status || 'Brak'} → ${newOrder.Status || 'Brak'} `,
                    );
                    hasRealChanges = true;
                }

                if (oldOrder.Osoba !== newOrder.Osoba && oldOrder['Do kogo'] !== newOrder['Do kogo']) {
                    const oldPerson = oldOrder.Osoba || oldOrder['Do kogo'] || '';
                    const newPerson = newOrder.Osoba || newOrder['Do kogo'] || '';
                    if (oldPerson.trim() !== '' || newPerson.trim() !== '') {
                        changes.push(
                            `Zmieniono osobę dla zamówienia "${orderName}": ${oldPerson || 'Brak'} → ${newPerson || 'Brak'} `,
                        );
                        hasRealChanges = true;
                    }
                }

                if (oldOrder.Paleta !== newOrder.Paleta) {
                    const oldPaleta = oldOrder.Paleta || '';
                    const newPaleta = newOrder.Paleta || '';
                    if (oldPaleta.trim() !== '' || newPaleta.trim() !== '') {
                        changes.push(
                            `Zmieniono paletę dla zamówienia "${orderName}": ${oldPaleta || 'Brak'} → ${newPaleta || 'Brak'} `,
                        );
                        hasRealChanges = true;
                    }
                }

                if (oldOrder.Uwagi !== newOrder.Uwagi) {
                    const oldUwagi = oldOrder.Uwagi || '';
                    const newUwagi = newOrder.Uwagi || '';
                    if (oldUwagi.trim() !== '' || newUwagi.trim() !== '') {
                        changes.push(`Zmieniono uwagi dla zamówienia "${orderName}"`);
                        hasRealChanges = true;
                    }
                }

                if (oldOrder.Wymiar !== newOrder.Wymiar) {
                    const oldWymiar = oldOrder.Wymiar || '';
                    if (oldWymiar.trim() !== '') {
                        changes.push(
                            `Zmieniono wymiar dla zamówienia "${orderName}": ${oldOrder.Wymiar || 'Brak'} → ${newOrder.Wymiar || 'Brak'} `,
                        );
                        hasRealChanges = true;
                    }
                }

                if (oldOrder.Ilość !== newOrder.Ilość && oldOrder.Sztuki !== newOrder.Sztuki) {
                    const oldQty = oldOrder.Ilość || oldOrder.Sztuki || 0;
                    const newQty = newOrder.Ilość || newOrder.Sztuki || 0;
                    if (oldQty > 0 && newQty > 0 && oldQty !== newQty) {
                        changes.push(
                            `Zmieniono ilość dla zamówienia "${orderName}": ${oldQty} → ${newQty} `,
                        );
                        hasRealChanges = true;
                    }
                }

                if (hasRealChanges) {
                    modifiedCount++;
                }
            }
        });

        if (modifiedCount > 10) {
            return [];
        }

        return changes;
    }

    return { detectOrderChanges, logOrderChange };
}

module.exports = createOrderChangeLogger;
