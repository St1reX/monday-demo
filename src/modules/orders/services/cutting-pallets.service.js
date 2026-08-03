const createRelationalCuttingPalletsService = require('./relational-cutting-pallets.service');

function createCuttingPalletsService({ db, ordersBroadcast }) {
    const relationalCuttingPalletsService = createRelationalCuttingPalletsService({ db });

    function getCuttingPallets(tab, callback) {
        relationalCuttingPalletsService
            .list(tab)
            .then((pallets) => callback(null, pallets))
            .catch(callback);
    }

    function saveCuttingPallets(tab, pallets, callback) {
        relationalCuttingPalletsService
            .replace(tab, pallets)
            .then(() => {
                callback(null);

                ordersBroadcast.broadcastMessage({
                    type: 'cutting_pallets_update',
                    tab,
                    pallets,
                });
            })
            .catch(callback);
    }

    return {
        getCuttingPallets,
        saveCuttingPallets,
    };
}

module.exports = createCuttingPalletsService;
