const { requireAuth } = require('../admin/middleware/auth.middleware');
const { requireDepartment, requirePrivilege } = require('./permission.middleware');

function createPreStaticPermissionGuards() {
    return [];
}

function installPermissionGuards(app) {
    const progi = { department: 'progi' };
    const productBodyDepartment = (req) =>
        req.query?.dept || req.query?.department || req.body?.dept || req.body?.department;
    const productQueryDepartment = (req) => req.query?.dept || req.query?.department;
    const brakiOrdersDepartment = (req) =>
        req.query?.dept ||
        req.query?.department ||
        req.body?.dept ||
        req.body?.department ||
        currentUserDepartment(req);
    const brakiWriteDepartment = (req) =>
        req.body?.department ||
        req.body?.dept ||
        req.query?.department ||
        req.query?.dept ||
        'progi';
    const brakiArchiveDepartment = (req) =>
        req.query?.dept ||
        req.query?.department ||
        req.body?.department ||
        req.body?.dept ||
        'progi';
    const notificationTypeModule = (req) => {
        if (req.body?.type === 'braki') return 'shortages';
        if (req.body?.type === 'hurt') return 'orders';
        return ['orders', 'shortages'];
    };
    const notificationReadModule = (req) => {
        const department = String(req.params?.dept || '').toLowerCase();
        if (department === 'magazyn' || department === 'warehouse') return 'warehouse';
        if (department === 'laser') return 'laser';
        return notificationTypeModule(req);
    };
    const notificationReadDepartment = (req) => {
        const department = String(req.params?.dept || '').toLowerCase();
        if (['magazyn', 'warehouse', 'laser'].includes(department)) return null;
        return department;
    };
    const isShortagesStatusesRequest = (req) => req.query?.type === 'shortages';
    const requireDepartmentUnless = (predicate, options = {}) => (req, res, next) => {
        if (predicate(req)) return next();
        return requireDepartment(options)(req, res, next);
    };
    const ordersListDepartment = (req) =>
        req.query?.department ||
        req.query?.dept ||
        req.body?.department ||
        req.body?.dept ||
        'progi';
    const legacyOrdersDepartment = (req) =>
        req.query?.department ||
        req.query?.dept ||
        req.body?.department ||
        req.body?.dept ||
        'progi';
    const archiveWriteDepartment = (req) =>
        req.body?.department ||
        req.body?.dept ||
        req.query?.department ||
        req.query?.dept ||
        'progi';
    const currentUserDepartment = (req) =>
        req.session?.user?.access?.departments?.[0]?.departmentSlug || 'progi';

    // Account and user settings.
    app.post('/api/auth/change-password', requireAuth);
    app.post('/api/auth/upload-avatar', requireAuth);
    app.get('/api/auth/users', requireAuth);
    app.get('/api/user/settings', requireAuth);
    app.post('/api/user/settings', requireAuth);

    // Users and admin monitoring.
    app.get(
        '/api/admin/access-options',
        requireAuth,
        requirePrivilege('admin-users', { level: 'read' }),
    );
    app.get('/api/admin/users', requireAuth, requirePrivilege('admin-users', { level: 'manage' }));
    app.post('/api/admin/users', requireAuth, requirePrivilege('admin-users', { level: 'manage' }));
    app.post(
        '/api/admin/users/:id',
        requireAuth,
        requirePrivilege('admin-users', { level: 'manage' }),
    );
    app.post(
        '/api/admin/users/:id/password',
        requireAuth,
        requirePrivilege('admin-users', { level: 'manage' }),
    );
    app.delete(
        '/api/admin/users/:id',
        requireAuth,
        requirePrivilege('admin-users', { level: 'manage' }),
    );
    app.get(
        '/admin/connected-ips',
        requireAuth,
        requirePrivilege('admin-users', { level: 'read' }),
    );
    app.get('/admin/ip-nick-list', requireAuth, requirePrivilege('admin-users', { level: 'read' }));
    app.get('/admin/my-ip', requireAuth, requirePrivilege('admin-users', { level: 'read' }));
    app.post(
        '/admin/update-nickname',
        requireAuth,
        requirePrivilege('admin-users', { level: 'manage' }),
    );
    app.delete(
        '/admin/nickname/:ip',
        requireAuth,
        requirePrivilege('admin-users', { level: 'manage' }),
    );
    app.get('/admin/order-logs', requireAuth, requirePrivilege('admin-users', { level: 'read' }));
    app.get(
        '/api/admin/statistics',
        requireAuth,
        requirePrivilege('admin-users', { level: 'read' }),
    );
    app.delete(
        '/api/admin/statistics',
        requireAuth,
        requirePrivilege('admin-users', { level: 'manage' }),
    );
    app.get(
        '/admin/accounting-data',
        requireAuth,
        requirePrivilege('admin-users', { level: 'manage' }),
    );
    app.post(
        '/admin/accounting-entry',
        requireAuth,
        requirePrivilege('admin-users', { level: 'manage' }),
    );
    app.delete(
        '/admin/accounting-entry/:id',
        requireAuth,
        requirePrivilege('admin-users', { level: 'manage' }),
    );

    // Orders, archive and legacy tab stores.
    app.all(
        '/orders',
        requireAuth,
        requirePrivilege('orders', { department: legacyOrdersDepartment }),
        requireDepartment({ department: legacyOrdersDepartment }),
    );
    app.delete(
        '/orders/:tab/items/:itemId',
        requireAuth,
        requirePrivilege('orders', { level: 'write', department: legacyOrdersDepartment }),
        requireDepartment({ level: 'write', department: legacyOrdersDepartment }),
    );
    app.post(
        '/api/patch-order',
        requireAuth,
        requirePrivilege('orders', { level: 'write', department: legacyOrdersDepartment }),
        requireDepartment({ level: 'write', department: legacyOrdersDepartment }),
    );
    app.all(
        '/orders_list',
        requireAuth,
        requirePrivilege('orders', { department: ordersListDepartment }),
        requireDepartment({ department: ordersListDepartment }),
    );
    app.patch(
        '/orders_list/:id/department',
        requireAuth,
        requirePrivilege('orders', { level: 'write', department: ordersListDepartment }),
        requireDepartment({ level: 'write', department: ordersListDepartment }),
    );
    app.post(
        '/orders_list/:id/ready-for-warehouse',
        requireAuth,
        requirePrivilege('orders', { level: 'write', department: ordersListDepartment }),
        requireDepartment({ level: 'write', department: ordersListDepartment }),
    );
    app.all(
        '/archive_orders',
        requireAuth,
        requirePrivilege('orders', { department: ordersListDepartment }),
        requireDepartment({ department: ordersListDepartment }),
    );
    app.post(
        '/archive_orders/append',
        requireAuth,
        requirePrivilege('orders', { level: 'write', department: archiveWriteDepartment }),
        requireDepartment({ level: 'write', department: archiveWriteDepartment }),
    );
    app.all(
        '/dates',
        requireAuth,
        requirePrivilege('orders', { department: legacyOrdersDepartment }),
        requireDepartment({ department: legacyOrdersDepartment }),
    );
    app.all(
        '/cutting_pallets',
        requireAuth,
        requirePrivilege('orders', { department: legacyOrdersDepartment }),
        requireDepartment({ department: legacyOrdersDepartment }),
    );
    app.get(
        '/api/merge/list-departments',
        requireAuth,
        requirePrivilege('orders', { level: 'read', ...progi }),
        requireDepartment({ level: 'read', ...progi }),
    );
    app.get(
        '/api/merge/list-tabs',
        requireAuth,
        requirePrivilege('orders', { level: 'read', ...progi }),
        requireDepartment({ level: 'read', ...progi }),
    );
    app.get(
        '/api/merge/get-pallet-products',
        requireAuth,
        requirePrivilege('orders', { level: 'read', ...progi }),
        requireDepartment({ level: 'read', ...progi }),
    );
    app.all(
        '/company_stats',
        requireAuth,
        requirePrivilege('orders', { department: legacyOrdersDepartment }),
        requireDepartment({ department: legacyOrdersDepartment }),
    );

    // Shortages.
    app.get(
        '/api/braki-orders',
        requireAuth,
        requirePrivilege('shortages', { level: 'read', department: brakiOrdersDepartment }),
    );
    app.post(
        '/api/braki-orders',
        requireAuth,
        requirePrivilege('shortages', { level: 'write', department: brakiOrdersDepartment }),
    );
    app.patch(
        '/api/braki-orders/:id',
        requireAuth,
        requirePrivilege('shortages', { level: 'write', department: brakiOrdersDepartment }),
    );
    app.patch(
        '/api/braki-orders/:id/department',
        requireAuth,
        requirePrivilege('shortages', { level: 'write', department: brakiOrdersDepartment }),
    );
    app.all(
        '/braki_archive_orders',
        requireAuth,
        requirePrivilege('shortages', { department: brakiArchiveDepartment }),
    );
    app.post(
        '/api/braki/complete-order',
        requireAuth,
        requirePrivilege('shortages', { level: 'write', department: brakiWriteDepartment }),
    );
    app.all(
        '/braki_stats',
        requireAuth,
        requirePrivilege('shortages', { department: brakiWriteDepartment }),
    );
    app.get(
        '/admin/api-keys',
        requireAuth,
        requirePrivilege('shortages', { level: 'manage', ...progi }),
        requireDepartment({ level: 'manage', ...progi }),
    );
    app.get(
        '/admin/api-logs',
        requireAuth,
        requirePrivilege('shortages', { level: 'manage', ...progi }),
        requireDepartment({ level: 'manage', ...progi }),
    );
    app.post(
        '/admin/regenerate-api-key',
        requireAuth,
        requirePrivilege('shortages', { level: 'manage', ...progi }),
        requireDepartment({ level: 'manage', ...progi }),
    );

    // Products and SKU assets.
    app.get(
        '/api/products/departments',
        requireAuth,
        requirePrivilege('products', { level: 'read' }),
    );
    app.get(
        '/api/products',
        requireAuth,
        requirePrivilege(['products', 'orders', 'shortages'], {
            level: 'read',
            department: productQueryDepartment,
        }),
        requireDepartment({ level: 'read', department: productQueryDepartment }),
    );
    app.post(
        '/api/products/add',
        requireAuth,
        requirePrivilege('products', { level: 'write', department: productBodyDepartment }),
        requireDepartment({ level: 'write', department: productBodyDepartment }),
    );
    app.put(
        '/api/products/:sku',
        requireAuth,
        requirePrivilege('products', { level: 'write', department: productQueryDepartment }),
        requireDepartment({ level: 'write', department: productQueryDepartment }),
    );
    app.delete(
        '/api/products/:sku',
        requireAuth,
        requirePrivilege('products', { level: 'write', department: productQueryDepartment }),
        requireDepartment({ level: 'write', department: productQueryDepartment }),
    );
    app.post(
        '/admin/update-sku-dimension',
        requireAuth,
        requirePrivilege('products', { level: 'write', departmentBody: 'dept' }),
        requireDepartment({ level: 'write', departmentBody: 'dept' }),
    );
    app.post(
        '/admin/update-sku-assignment',
        requireAuth,
        requirePrivilege('products', { level: 'write', department: productBodyDepartment }),
        requireDepartment({ level: 'write', department: productBodyDepartment }),
    );
    app.post(
        '/admin/assign-product',
        requireAuth,
        requirePrivilege(['products', 'orders'], { level: 'write', department: productBodyDepartment }),
        requireDepartment({ level: 'write', department: productBodyDepartment }),
    );
    app.get(
        '/admin/sku-assignments',
        requireAuth,
        requirePrivilege('products', { level: 'read', department: productQueryDepartment }),
        requireDepartment({ level: 'read', department: productQueryDepartment }),
    );
    app.get(
        '/admin/order-creators',
        requireAuth,
        requirePrivilege('products', { level: 'manage', ...progi }),
        requireDepartment({ level: 'manage', ...progi }),
    );
    app.all('/tasks', requireAuth, requirePrivilege('projects'));
    app.get(
        '/api/:dept/contractors',
        requireAuth,
        requirePrivilege(['products', 'orders'], { departmentParam: 'dept' }),
        requireDepartment({ departmentParam: 'dept' }),
    );
    app.post(
        '/api/:dept/contractors/:name',
        requireAuth,
        requirePrivilege('products', { level: 'write', departmentParam: 'dept' }),
        requireDepartment({ level: 'write', departmentParam: 'dept' }),
    );
    app.delete(
        '/api/:dept/contractors/:name',
        requireAuth,
        requirePrivilege('products', { level: 'write', departmentParam: 'dept' }),
        requireDepartment({ level: 'write', departmentParam: 'dept' }),
    );
    app.get(
        '/list-dxf-progi/:skuNumber',
        requireAuth,
        requirePrivilege(['products', 'orders', 'shortages'], {
            level: 'read',
            department: legacyOrdersDepartment,
        }),
        requireDepartment({ level: 'read', department: legacyOrdersDepartment }),
    );
    app.get(
        '/list-all-dxf-progi',
        requireAuth,
        requirePrivilege(['products', 'orders', 'shortages'], {
            level: 'read',
            department: legacyOrdersDepartment,
        }),
        requireDepartment({ level: 'read', department: legacyOrdersDepartment }),
    );
    app.get(
        '/download-dxf-progi/:filename',
        requireAuth,
        requirePrivilege(['products', 'orders', 'shortages'], {
            level: 'read',
            department: legacyOrdersDepartment,
        }),
        requireDepartment({ level: 'read', department: legacyOrdersDepartment }),
    );
    app.post(
        '/delete-dxf-progi',
        requireAuth,
        requirePrivilege('products', { level: 'write', ...progi }),
        requireDepartment({ level: 'write', ...progi }),
    );
    app.post(
        '/upload-dxf-progi',
        requireAuth,
        requirePrivilege('products', { level: 'write', ...progi }),
        requireDepartment({ level: 'write', ...progi }),
    );
    app.post(
        '/delete-manufacturing-image-progi',
        requireAuth,
        requirePrivilege('products', { level: 'write', ...progi }),
        requireDepartment({ level: 'write', ...progi }),
    );
    app.post(
        '/upload-screenshot',
        requireAuth,
        requirePrivilege('products', { level: 'write', ...progi }),
        requireDepartment({ level: 'write', ...progi }),
    );
    app.post(
        '/api/upload-product-photo/progi',
        requireAuth,
        requirePrivilege('products', { level: 'write', ...progi }),
        requireDepartment({ level: 'write', ...progi }),
    );
    app.post(
        '/upload-manufacturing-image-progi',
        requireAuth,
        requirePrivilege('products', { level: 'write', ...progi }),
        requireDepartment({ level: 'write', ...progi }),
    );
    app.post(
        '/upload-sku-thumbnail-progi',
        requireAuth,
        requirePrivilege('products', { level: 'write', ...progi }),
        requireDepartment({ level: 'write', ...progi }),
    );

    // Warehouse and laser.
    app.get(
        '/pallets',
        requireAuth,
        requirePrivilege(['warehouse', 'orders'], { level: 'read', department: legacyOrdersDepartment }),
        requireDepartment({ level: 'read', department: legacyOrdersDepartment }),
    );
    app.post(
        '/pallets',
        requireAuth,
        requirePrivilege(['warehouse', 'orders'], { level: 'write', department: legacyOrdersDepartment }),
        requireDepartment({ level: 'write', department: legacyOrdersDepartment }),
    );
    app.delete(
        '/pallets',
        requireAuth,
        requirePrivilege(['warehouse', 'orders'], { level: 'write', department: legacyOrdersDepartment }),
        requireDepartment({ level: 'write', department: legacyOrdersDepartment }),
    );
    app.get('/rolls', requireAuth, requirePrivilege('warehouse', { level: 'read' }));
    app.post('/rolls', requireAuth, requirePrivilege('warehouse', { level: 'write' }));
    app.get(
        '/api/laser/types',
        requireAuth,
        requirePrivilege(['laser', 'orders', 'shortages'], { level: 'read' }),
    );
    app.get('/api/laser/statuses', requireAuth, requirePrivilege('laser', { level: 'read' }));
    app.get('/api/laser/orders', requireAuth, requirePrivilege('laser', { level: 'read' }));
    app.post(
        '/api/laser/update-status',
        requireAuth,
        requirePrivilege('laser', { level: 'write' }),
    );
    app.get('/api/laser/history', requireAuth, requirePrivilege('laser', { level: 'read' }));
    app.get('/api/laser/unread-count', requireAuth, requirePrivilege('laser', { level: 'read' }));

    // Announcements.
    app.get(
        '/api/announcements/targets',
        requireAuth,
        requirePrivilege('announcements', { level: 'read' }),
    );
    app.get(
        '/api/announcements/:id/stats',
        requireAuth,
        requirePrivilege('announcements', { level: 'manage' }),
    );
    app.delete(
        '/api/announcements/:id',
        requireAuth,
        requirePrivilege('announcements', { level: 'manage' }),
    );
    app.post(
        '/api/announcements',
        requireAuth,
        requirePrivilege('announcements', { level: 'write' }),
    );
    app.put(
        '/api/announcements/:id',
        requireAuth,
        requirePrivilege('announcements', { level: 'write' }),
    );
    app.get(
        '/api/announcements',
        requireAuth,
        requirePrivilege('announcements', { level: 'read' }),
    );
    app.get(
        '/api/announcements/unread-count',
        requireAuth,
        requirePrivilege('announcements', { level: 'read' }),
    );
    app.get(
        '/api/announcements/unread',
        requireAuth,
        requirePrivilege('announcements', { level: 'read' }),
    );
    app.post(
        '/api/announcements/read-all',
        requireAuth,
        requirePrivilege('announcements', { level: 'read' }),
    );
    app.post(
        '/api/announcements/:id/read',
        requireAuth,
        requirePrivilege('announcements', { level: 'read' }),
    );
    app.post(
        '/api/announcements/:id/comments',
        requireAuth,
        requirePrivilege('announcements', { level: 'write' }),
    );
    app.post(
        '/api/announcements/:id/reactions',
        requireAuth,
        requirePrivilege('announcements', { level: 'write' }),
    );

    // Projects and tickets.
    app.get('/api/projects/users', requireAuth, requirePrivilege('projects', { level: 'read' }));
    app.get(
        '/api/projects/categories',
        requireAuth,
        requirePrivilege('projects', { level: 'read' }),
    );
    app.get('/api/projects/tasks', requireAuth, requirePrivilege('projects', { level: 'read' }));
    app.get(
        '/api/projects/tasks/unread-counts',
        requireAuth,
        requirePrivilege('projects', { level: 'read' }),
    );
    app.get(
        '/api/projects/tasks/:id',
        requireAuth,
        requirePrivilege('projects', { level: 'read' }),
    );
    app.post('/api/projects/tasks', requireAuth, requirePrivilege('projects', { level: 'write' }));
    app.put(
        '/api/projects/tasks/:id',
        requireAuth,
        requirePrivilege('projects', { level: 'write' }),
    );
    app.delete(
        '/api/projects/tasks/:id',
        requireAuth,
        requirePrivilege('projects', { level: 'write' }),
    );
    app.post(
        '/api/projects/tasks/:id/comments',
        requireAuth,
        requirePrivilege('projects', { level: 'write' }),
    );
    app.get(
        '/api/projects/tasks/:id/comments',
        requireAuth,
        requirePrivilege('projects', { level: 'read' }),
    );
    app.delete(
        '/api/projects/tasks/:taskId/comments/:commentId',
        requireAuth,
        requirePrivilege('projects', { level: 'write' }),
    );
    app.post(
        '/api/projects/tasks/:id/assign',
        requireAuth,
        requirePrivilege('projects', { level: 'write' }),
    );
    app.delete(
        '/api/projects/tasks/:id/assign/:userId',
        requireAuth,
        requirePrivilege('projects', { level: 'write' }),
    );
    app.get(
        '/api/projects/tasks/:id/activity',
        requireAuth,
        requirePrivilege('projects', { level: 'read' }),
    );
    app.get(
        '/api/projects/my-tasks/count',
        requireAuth,
        requirePrivilege('projects', { level: 'read' }),
    );
    app.post(
        '/api/projects/tasks/:id/read',
        requireAuth,
        requirePrivilege('projects', { level: 'write' }),
    );
    app.get(
        '/api/projects/unread-total',
        requireAuth,
        requirePrivilege('projects', { level: 'read' }),
    );
    app.get('/api/tickets', requireAuth, requirePrivilege('tickets'));
    app.post('/api/tickets', requireAuth, requirePrivilege('tickets'));
    app.post('/api/tickets/:id/messages', requireAuth, requirePrivilege('tickets'));
    app.post(
        '/api/tickets/:id/status',
        requireAuth,
        requirePrivilege('tickets', { level: 'manage' }),
    );
    app.delete('/api/tickets/:id', requireAuth, requirePrivilege('tickets', { level: 'manage' }));

    // Chat.
    app.get('/admin/chat/groups', requireAuth, requirePrivilege('chat', { level: 'manage' }));
    app.post('/admin/chat/groups', requireAuth, requirePrivilege('chat', { level: 'manage' }));
    app.put('/admin/chat/groups/:id', requireAuth, requirePrivilege('chat', { level: 'manage' }));
    app.delete(
        '/admin/chat/groups/:id',
        requireAuth,
        requirePrivilege('chat', { level: 'manage' }),
    );
    app.get(
        '/admin/chat/history/:type/:id',
        requireAuth,
        requirePrivilege('chat', { level: 'manage' }),
    );
    app.post(
        '/admin/chat/clear/:type/:id',
        requireAuth,
        requirePrivilege('chat', { level: 'manage' }),
    );
    app.get('/chat/read-position/:ip', requireAuth, requirePrivilege('chat', { level: 'read' }));
    app.post('/api/chat/upload', requireAuth, requirePrivilege('chat', { level: 'write' }));
    app.get('/api/chat/orders', requireAuth, requirePrivilege('chat', { level: 'read' }));
    app.get(
        '/api/magazyn/chat/unread-counts',
        requireAuth,
        requirePrivilege(['chat', 'warehouse'], { level: 'read' }),
    );

    // Print jobs admin panel. Printer-client API routes keep their API-key auth.
    app.get(
        '/admin/print-jobs/departments',
        requireAuth,
        requirePrivilege('print-jobs', { level: 'manage' }),
    );
    app.get(
        '/admin/print-jobs/clients',
        requireAuth,
        requirePrivilege('print-jobs', { level: 'manage' }),
    );
    app.post(
        '/admin/print-jobs/clients',
        requireAuth,
        requirePrivilege('print-jobs', { level: 'manage' }),
    );
    app.get(
        '/admin/print-jobs/clients/:clientId',
        requireAuth,
        requirePrivilege('print-jobs', { level: 'manage' }),
    );
    app.get(
        '/admin/print-jobs/clients/:clientId/jobs',
        requireAuth,
        requirePrivilege('print-jobs', { level: 'manage' }),
    );
    app.get(
        '/admin/print-jobs/jobs',
        requireAuth,
        requirePrivilege('print-jobs', { level: 'manage' }),
    );
    app.post(
        '/admin/print-jobs/jobs',
        requireAuth,
        requirePrivilege('print-jobs', { level: 'manage' }),
    );
    app.patch(
        '/admin/print-jobs/jobs/:jobId/status',
        requireAuth,
        requirePrivilege('print-jobs', { level: 'manage' }),
    );

    // Department config and notifications.
    app.get('/api/departments', requireAuth);
    app.get(
        '/api/departments/:departmentSlug/statuses',
        requireAuth,
        requirePrivilege(['orders', 'shortages'], {
            level: 'read',
            departmentParam: 'departmentSlug',
        }),
        requireDepartmentUnless(isShortagesStatusesRequest, {
            level: 'read',
            departmentParam: 'departmentSlug',
        }),
    );
    app.get(
        '/api/departments/:departmentSlug/grafik',
        requireAuth,
        requirePrivilege('orders', { level: 'read', departmentParam: 'departmentSlug' }),
        requireDepartment({ level: 'read', departmentParam: 'departmentSlug' }),
    );
    app.post(
        '/api/departments/:departmentSlug/grafik',
        requireAuth,
        requirePrivilege('orders', { level: 'write', departmentParam: 'departmentSlug' }),
        requireDepartment({ level: 'write', departmentParam: 'departmentSlug' }),
    );
    app.get(
        '/api/departments/notifications',
        requireAuth,
        requireDepartment({ level: 'read', department: currentUserDepartment }),
    );
    app.get(
        '/api/departments/:dept/unread-count',
        requireAuth,
        requirePrivilege('orders', { level: 'read', departmentParam: 'dept' }),
        requireDepartment({ level: 'read', departmentParam: 'dept' }),
    );
    app.get(
        '/api/departments/:dept/notifications-detail',
        requireAuth,
        requireDepartment({ level: 'read', departmentParam: 'dept' }),
    );
    app.post(
        '/api/departments/:dept/read',
        requireAuth,
        requirePrivilege(notificationReadModule, {
            level: 'read',
            department: notificationReadDepartment,
        }),
        requireDepartmentUnless((req) => req.body?.type === 'braki', {
            level: 'read',
            department: notificationReadDepartment,
        }),
    );
}

module.exports = {
    createPreStaticPermissionGuards,
    installPermissionGuards,
};
