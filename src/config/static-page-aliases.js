const express = require('express');
const path = require('path');

const PRODUCTION_DEPARTMENTS = new Set(['progi', 'blotniki', 'ss', 'opaski']);

function setupStaticPageAliases(app, { rootDir }) {
    const publicDir = path.join(rootDir, 'public');
    const pagesDir = path.join(publicDir, 'pages');
    const dzialyDir = path.join(pagesDir, 'dzialy');
    const dzialyPagesDir = path.join(dzialyDir, 'shared');
    const progiPagesDir = path.join(dzialyDir, 'progi');
    const magazynPagesDir = path.join(dzialyDir, 'magazyn');
    const uploadsDir = path.join(rootDir, 'data', 'uploads');
    const progiUploadsDir = path.join(uploadsDir, 'products', 'progi');
    const contractorUploadsDir = path.join(uploadsDir, 'order-contractors');

    app.get('/', (req, res) => {
        res.redirect(302, '/logowanie');
    });

    app.use('/logowanie', express.static(path.join(pagesDir, 'auth', 'logowanie')));
    app.use('/ustawienia', express.static(path.join(pagesDir, 'account', 'ustawienia')));
    app.use('/dzialy/admin', express.static(path.join(dzialyDir, 'admin')));
    app.use('/dzialy/laser', express.static(path.join(dzialyDir, 'laser')));
    app.get('/lib/order-logic.js', (req, res) => {
        res.sendFile(path.join(publicDir, 'components', 'shared', 'order-logic.js'));
    });
    app.use('/lib', express.static(path.join(publicDir, 'vendor')));
    app.get('/background.png', (req, res) => {
        res.sendFile(path.join(publicDir, 'assets', 'shared', 'app-background.png'));
    });
    app.get('/testss.png', (req, res) => {
        res.sendFile(path.join(publicDir, 'assets', 'shared', 'auth-motivation.png'));
    });
    app.get('/global-background.css', (req, res) => {
        res.sendFile(path.join(publicDir, 'styles', 'global-background.css'));
    });
    app.get('/shared-mobile.css', (req, res) => {
        res.sendFile(path.join(publicDir, 'styles', 'shared-mobile.css'));
    });
    app.get('/config.js', (req, res) => {
        res.sendFile(path.join(publicDir, 'components', 'shared', 'config.js'));
    });
    app.get('/highlight-product.js', (req, res) => {
        res.sendFile(path.join(publicDir, 'components', 'shared', 'highlight-product.js'));
    });
    app.get('/order-chat-integration.js', (req, res) => {
        res.sendFile(path.join(publicDir, 'components', 'shared', 'order-chat-integration.js'));
    });
    app.get('/orders-socket.js', (req, res) => {
        res.sendFile(path.join(publicDir, 'components', 'shared', 'orders-socket.js'));
    });
    app.get('/socket-client.js', (req, res) => {
        res.sendFile(path.join(publicDir, 'components', 'shared', 'socket-client.js'));
    });
    app.use('/uploads', express.static(uploadsDir));
    app.use('/dzialy/magazyn/ordersphoto', express.static(contractorUploadsDir));
    app.use('/dzialy/progi/ordersphoto', express.static(contractorUploadsDir));
    app.use('/assets/order-contractors', express.static(contractorUploadsDir));
    app.use('/dzialy/progi/bolmazdj', express.static(path.join(progiUploadsDir, 'product-photos')));
    app.use('/dzialy/progi/plikidxf', express.static(path.join(progiUploadsDir, 'dxf')));
    app.use(
        '/dzialy/progi/productinfophoto',
        express.static(path.join(progiUploadsDir, 'manufacturing')),
    );
    app.use('/dzialy/progi/screenshots', express.static(path.join(progiUploadsDir, 'screenshots')));
    app.use('/ustawienia/avatars', express.static(path.join(uploadsDir, 'avatars')));
    app.use(
        '/dzialy/Uzytkownik/komentarze-zdjecia',
        express.static(path.join(uploadsDir, 'project-comments')),
    );

    app.get('/dzialy/index.html', (req, res) => {
        res.sendFile(path.join(dzialyPagesDir, 'index.html'));
    });

    app.get('/dzialy/ogloszenia.html', (req, res) => {
        res.sendFile(path.join(dzialyDir, 'ogloszenia', 'ogloszenia.html'));
    });

    app.get('/dzialy/ogloszenia/ogloszenia.html', (req, res) => {
        res.sendFile(path.join(dzialyDir, 'ogloszenia', 'ogloszenia.html'));
    });

    app.get('/pages/dzialy/shared/ogloszenia.html', (req, res) => {
        res.sendFile(path.join(dzialyDir, 'ogloszenia', 'ogloszenia.html'));
    });

    app.get('/dzialy/magazyn/menumagazyn.html', (req, res) => {
        res.redirect(301, '/dzialy/magazyn/warehouse-orders.html');
    });

    app.get('/dzialy/magazyn/order-chat.html', (req, res) => {
        res.sendFile(path.join(magazynPagesDir, 'order-chat.html'));
    });

    app.get('/dzialy/magazyn/warehouse-orders.html', (req, res) => {
        res.sendFile(path.join(magazynPagesDir, 'warehouse-orders.html'));
    });

    app.get('/dzialy/magazyn/warehouse-order-detail.html', (req, res) => {
        res.sendFile(path.join(magazynPagesDir, 'warehouse-order-detail.html'));
    });

    app.get('/dzialy/magazyn/podglad-zamowienia.html', (req, res) => {
        res.sendFile(path.join(magazynPagesDir, 'contractor-order-view.html'));
    });

    app.get('/podglad-zamowienia.html', (req, res) => {
        res.sendFile(path.join(magazynPagesDir, 'contractor-order-view.html'));
    });

    app.get('/dzialy/magazyn/warehouse-pallets.html', (req, res) => {
        res.sendFile(path.join(magazynPagesDir, 'warehouse-pallets.html'));
    });

    app.get('/dzialy/magazyn/warehouse-packages.html', (req, res) => {
        res.sendFile(path.join(magazynPagesDir, 'warehouse-packages.html'));
    });

    app.get('/dzialy/Uzytkownik/uzytkownik.html', (req, res) => {
        const query = req.originalUrl.includes('?') ? `?${req.originalUrl.split('?')[1]}` : '';
        res.redirect(301, `/dzialy/projekty/projekty.html${query}`);
    });

    app.get('/dzialy/projekty/projekty.html', (req, res) => {
        res.sendFile(path.join(dzialyDir, 'projekty', 'projekty.html'));
    });

    app.get('/dzialy/:department/menu.html', (req, res, next) => {
        if (!PRODUCTION_DEPARTMENTS.has(req.params.department)) return next();
        res.sendFile(path.join(dzialyPagesDir, 'menu.html'));
    });

    app.get('/dzialy/:department/braki.html', (req, res, next) => {
        if (!PRODUCTION_DEPARTMENTS.has(req.params.department)) return next();
        res.sendFile(path.join(dzialyPagesDir, 'braki.html'));
    });

    app.get('/dzialy/:department/order.html', (req, res, next) => {
        if (!PRODUCTION_DEPARTMENTS.has(req.params.department)) return next();
        res.sendFile(path.join(dzialyPagesDir, 'order.html'));
    });

    app.get('/dzialy/:department/index.html', (req, res, next) => {
        if (!PRODUCTION_DEPARTMENTS.has(req.params.department)) return next();
        const query = req.originalUrl.includes('?') ? `?${req.originalUrl.split('?')[1]}` : '';
        res.redirect(301, `/dzialy/${req.params.department}/order.html${query}`);
    });

    app.get('/dzialy/:department/grafik.html', (req, res, next) => {
        if (!PRODUCTION_DEPARTMENTS.has(req.params.department)) return next();
        res.sendFile(path.join(dzialyPagesDir, 'grafik.html'));
    });

    app.get('/dzialy/:department/instrukcje.html', (req, res, next) => {
        if (!PRODUCTION_DEPARTMENTS.has(req.params.department)) return next();
        res.sendFile(path.join(dzialyPagesDir, 'instrukcje.html'));
    });

    app.get('/dzialy/:department/regal.html', (req, res, next) => {
        if (!PRODUCTION_DEPARTMENTS.has(req.params.department)) return next();
        res.sendFile(path.join(dzialyPagesDir, 'regal.html'));
    });

    app.get('/dzialy/:department/archive.html', (req, res, next) => {
        if (!PRODUCTION_DEPARTMENTS.has(req.params.department)) return next();
        res.sendFile(path.join(dzialyPagesDir, 'archive.html'));
    });

    app.get('/dzialy/:department/braki_archive.html', (req, res, next) => {
        if (!PRODUCTION_DEPARTMENTS.has(req.params.department)) return next();
        res.sendFile(path.join(dzialyPagesDir, 'braki_archive.html'));
    });

    app.get('/dzialy/:department/cutting-pallet-view.html', (req, res, next) => {
        if (!PRODUCTION_DEPARTMENTS.has(req.params.department)) return next();
        res.sendFile(path.join(dzialyPagesDir, 'cutting-pallet-view.html'));
    });

    app.get('/dzialy/progi/blachy.html', (req, res) => {
        res.sendFile(path.join(progiPagesDir, 'blachy.html'));
    });
}

module.exports = setupStaticPageAliases;
