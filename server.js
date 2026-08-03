const express = require('express');
const path = require('path');
const http = require('http');
const bcrypt = require('bcrypt');

const ChatManager = require('./src/modules/chat/services/ChatManager');
const OrderChatManager = require('./src/modules/chat/services/OrderChatManager');

const configureExpressApp = require('./src/config/express-app');
const createSocketIoServer = require('./src/config/socket-io');
const setupStaticPageAliases = require('./src/config/static-page-aliases');
const createUploadDirectories = require('./src/config/upload-directories');
const createDatabaseConnection = require('./src/db - legacy/connection');
const createDataStore = require('./src/db - legacy/data-store');
const setupDatabaseSchema = require('./src/db - legacy/schema');

const { requireAuth } = require('./src/modules/admin/middleware/auth.middleware');
const {
    createPreStaticPermissionGuards,
    installPermissionGuards,
} = require('./src/modules/permissions/route-guards');
const setupAccountingRoutes = require('./src/modules/admin/routes/accounting.routes');
const setupAdminMonitoringRoutes = require('./src/modules/admin/routes/admin-monitoring.routes');
const setupAnnouncementsRoutes = require('./src/modules/admin/routes/announcements.routes');
const { setupAuthRoutes } = require('./src/modules/admin/routes/auth.routes');
const setupStatsRoutes = require('./src/modules/admin/routes/stats.routes');
const setupUserSettingsRoutes = require('./src/modules/admin/routes/user-settings.routes');

const setupAdminChatRoutes = require('./src/modules/chat/routes/admin-chat.routes');
const setupChatUploadRoutes = require('./src/modules/chat/routes/chat-upload.routes');
const setupOrderChatRoutes = require('./src/modules/chat/routes/order-chat.routes');
const createNicknameStore = require('./src/modules/chat/runtime/nicknames.store');
const createChatImageUpload = require('./src/modules/chat/uploads/chat.uploads');

const setupDepartmentAdminRoutes = require('./src/modules/departments/routes/department-admin.routes');
const setupDepartmentConfigRoutes = require('./src/modules/departments/routes/department-config.routes');
const setupDepartmentNotificationsRoutes = require('./src/modules/departments/routes/department-notifications.routes');

const setupPrintJobsRoutes = require('./src/modules/print-jobs/routes/print-jobs.routes');
const createMailTemplateService = require('./src/modules/print-jobs/services/mail-template.service');
const createPrintJobAlertsService = require('./src/modules/print-jobs/services/print-job-alerts.service');
const createPrintJobsService = require('./src/modules/print-jobs/services/print-jobs.service');
const createSmtpMailer = require('./src/modules/print-jobs/services/smtp-mailer.service');
const createPrintJobUpload = require('./src/modules/print-jobs/uploads/print-job.uploads');

const setupBrakiApiRoutes = require('./src/modules/braki/routes/braki-api.routes');

const setupArchiveRoutes = require('./src/modules/orders/routes/archive.routes');
const setupCuttingPalletsRoutes = require('./src/modules/orders/routes/cutting-pallets.routes');
const setupDepartmentOrdersRoutes = require('./src/modules/orders/routes/department-orders.routes');
const setupMergeRoutes = require('./src/modules/orders/routes/merge.routes');
const setupMetadataRoutes = require('./src/modules/orders/routes/metadata.routes');
const setupOrderManagementRoutes = require('./src/modules/orders/routes/order-management.routes');
const setupOrdersDataRoutes = require('./src/modules/orders/routes/orders-data.routes');
const createOrderLogsStore = require('./src/modules/orders/runtime/order-logs.store');
const createOrderChangeLogger = require('./src/modules/orders/services/order-change-log.service');
const createOrderManagementService = require('./src/modules/orders/services/order-management.service');
const setupOrdersSocket = require('./src/modules/orders/sockets/orders.socket');

const setupDxfRoutes = require('./src/modules/products/routes/dxf.routes');
const setupManufacturingRoutes = require('./src/modules/products/routes/manufacturing.routes');
const setupProductPhotoRoutes = require('./src/modules/products/routes/product-photo.routes');
const setupSKUThumbnailRoutes = require('./src/modules/products/routes/sku-thumbnail.routes');
const setupContractorRoutes = require('./src/modules/products/routes/contractor.routes');
const setupProductsRoutes = require('./src/modules/products/routes/products.routes');
const setupSKUAdminRoutes = require('./src/modules/products/routes/sku-admin.routes');
const createExternalProductsSyncService = require('./src/modules/products/services/external-products-sync.service');
const createDxfUploads = require('./src/modules/products/uploads/dxf.uploads');
const createManufacturingUploads = require('./src/modules/products/uploads/manufacturing.uploads');
const createProductPhotoUploads = require('./src/modules/products/uploads/product-photo.uploads');
const createContractorPhotoUpload = require('./src/modules/products/uploads/contractor.uploads');
const createNewProductUpload = require('./src/modules/products/uploads/new-product.uploads');
const createSKUThumbnailUpload = require('./src/modules/products/uploads/sku-thumbnail.uploads');

const setupProjectsRoutes = require('./src/modules/projects/routes/projects.routes');
const setupProjectTasksRoutes = require('./src/modules/projects/routes/project-tasks.routes');
const createTaskCommentImageUpload = require('./src/modules/projects/uploads/task-comment.uploads');

const setupClientRoutes = require('./src/modules/system/routes/client.routes');
const setupScreenshotRoutes = require('./src/modules/system/routes/screenshot.routes');
const setupSystemRoutes = require('./src/modules/system/routes/system.routes');
const createGracefulShutdown = require('./src/modules/system/runtime/graceful-shutdown');
const createScreenshotUploads = require('./src/modules/system/uploads/screenshot.uploads');

const setupTicketsRoutes = require('./src/modules/tickets/routes/tickets.routes');

const setupInventoryRoutes = require('./src/modules/warehouse/routes/inventory.routes');
const setupLaserRoutes = require('./src/modules/warehouse/routes/laser.routes');
const setupMagazynRoutes = require('./src/modules/warehouse/routes/magazyn.routes');
const createWarehouseMailNotificationsService = require('./src/modules/warehouse/services/warehouse-mail-notifications.service');

const {
    createDeferredSocketIoBroadcasts,
    createSocketIoBroadcasts,
} = require('./src/config/socket-broadcasts');
require('dotenv').config();

const app = express();
const server = http.createServer(app);
const port = process.env.PORT;
const host = process.env.HOST;
let io;
const { uploadScreenshotsProgi } = createScreenshotUploads(__dirname);
const { uploadDxfProgi } = createDxfUploads();
const uploadSKUThumbnailProgi = createSKUThumbnailUpload();
const uploadNewProduct = createNewProductUpload(__dirname);
const { ordersBroadcast } = createDeferredSocketIoBroadcasts({ getIo: () => io });
const { broadcastUpdate } = ordersBroadcast;

const db = createDatabaseConnection({ rootDir: __dirname });

const dataStore = createDataStore({
    db,
    ordersBroadcast,
    getNicknameByIp: (...args) => getNicknameByIp(...args),
    detectOrderChanges: (...args) => detectOrderChanges(...args),
    logOrderChange: (...args) => logOrderChange(...args),
});
const { getData, saveData, deleteData } = dataStore;

const { cookieParserMiddleware, rememberMeMiddleware, sessionMiddleware } = configureExpressApp({
    app,
    db,
    rootDir: __dirname,
    preStaticMiddlewares: createPreStaticPermissionGuards(),
});

setupStaticPageAliases(app, { rootDir: __dirname });

const {
    dxfProgiDir,
    productinfophotoProgiDir,
    bolmazdjProgiDir,
    chatUploadsDir,
    printJobUploadsDir,
    taskCommentUploadsDir,
} = createUploadDirectories(__dirname);

installPermissionGuards(app);

const { uploadManufacturingProgi } = createManufacturingUploads({ productinfophotoProgiDir });

const { uploadProductPhotoProgi } = createProductPhotoUploads({ bolmazdjProgiDir });

setupProductPhotoRoutes(app, { uploadProductPhotoProgi, requireAuth });

const uploadChatImage = createChatImageUpload(chatUploadsDir);

const uploadTaskCommentImage = createTaskCommentImageUpload(taskCommentUploadsDir);
const uploadPrintJobFile = createPrintJobUpload(printJobUploadsDir);

setupDxfRoutes(app, {
    dxfProgiDir,
    uploadDxfProgi,
    requireAuth,
});

setupScreenshotRoutes(app, { uploadScreenshotsProgi, requireAuth });
setupManufacturingRoutes(app, {
    productinfophotoProgiDir,
    uploadManufacturingProgi,
    requireAuth,
});
setupSKUThumbnailRoutes(app, { bolmazdjProgiDir, uploadSKUThumbnailProgi, requireAuth });

io = createSocketIoServer({
    server,
    sessionMiddleware,
    cookieParserMiddleware,
    rememberMeMiddleware,
});

const {
    announcementsBroadcast,
    brakiBroadcast,
    departmentsBroadcast,
    projectsBroadcast,
    ticketsBroadcast,
    warehouseBroadcast,
} = createSocketIoBroadcasts({ io });

setupOrdersSocket({ io, ordersBroadcast });

const chatManager = new ChatManager(io, { prisma: db.prisma });
const orderChatManager = new OrderChatManager(io, { prisma: db.prisma });

setupOrderChatRoutes(app, { rootDir: __dirname, db, orderChatManager });

const databaseSchemaReady = setupDatabaseSchema({ db, bcrypt });
const printJobsService = createPrintJobsService({ db, baseDir: __dirname, ordersBroadcast });
const printJobMailer = createSmtpMailer();
const printJobAlertsService = createPrintJobAlertsService({
    db,
    mailer: printJobMailer,
    templates: createMailTemplateService({
        templatesDir: path.join(__dirname, 'src', 'modules', 'print-jobs', 'templates'),
    }),
});
const warehouseMailNotifications = createWarehouseMailNotificationsService({
    mailer: createSmtpMailer(),
    templates: createMailTemplateService({
        templatesDir: path.join(__dirname, 'src', 'modules', 'warehouse', 'templates'),
    }),
});
const externalProductsSyncService = createExternalProductsSyncService({ db });

setupDepartmentConfigRoutes(app, { db, requireAuth });

const {
    deleteNicknameByIp,
    getNicknameByIp,
    ipNickMap,
    loadNicknames,
    saveNicknames,
    setNicknameForIp,
} = createNicknameStore({ rootDir: __dirname });

const { loadOrderLogs, orderLogs, saveOrderLogs } = createOrderLogsStore({ rootDir: __dirname });

const { detectOrderChanges, logOrderChange } = createOrderChangeLogger({
    getNicknameByIp,
    orderLogs,
    saveOrderLogs,
});

setupClientRoutes(app, { ipNickMap });
setupAdminMonitoringRoutes(app, {
    io,
    setNicknameForIp,
    deleteNicknameByIp,
    orderLogs,
    rootDir: __dirname,
});

setupSKUAdminRoutes(app, {
    db,
    rootDir: __dirname,
    getData,
    saveData,
    getNicknameByIp,
    requireAuth,
});
setupAdminChatRoutes(app, { chatManager });

setupSystemRoutes(app, { io });

setupMergeRoutes(app, { db });

const orderManagementService = createOrderManagementService({
    db,
    getNicknameByIp,
    ordersBroadcast,
});

setupOrdersDataRoutes(app, {
    db,
    getNicknameByIp,
    ordersBroadcast,
});

setupArchiveRoutes(app, {
    db,
    getNicknameByIp,
    ordersBroadcast,
});

setupMetadataRoutes(app, {
    db,
    ordersBroadcast,
});

setupCuttingPalletsRoutes(app, {
    db,
    ordersBroadcast,
});

setupLaserRoutes(app, { db, getData, saveData, requireAuth, ordersBroadcast });

setupOrderManagementRoutes(app, {
    orderManagementService,
});

const warehouseApiReady = setupMagazynRoutes(app, {
    baseDir: __dirname,
    db,
    getData,
    saveData,
    warehouseBroadcast,
    ordersBroadcast,
    warehouseMailNotifications,
    requireAuth,
});

setupDepartmentOrdersRoutes(app, {
    db,
    getData,
    saveData,
    getNicknameByIp,
    ordersBroadcast,
    warehouseMailNotifications,
});

setupChatUploadRoutes(app, { chatUploadsDir, uploadChatImage });

setupStatsRoutes(app, { db, rootDir: __dirname, requireAuth });

setupContractorRoutes(app, { baseDir: __dirname, createContractorPhotoUpload, db, requireAuth });

setupInventoryRoutes(app, {
    db,
    getData,
    saveData,
    deleteData,
    ordersBroadcast,
    requireAuth,
    warehouseBroadcast,
});

setupDepartmentAdminRoutes(app, { db, rootDir: __dirname, requireAuth });

loadNicknames();
loadOrderLogs();

const gracefulShutdown = createGracefulShutdown({
    saveNicknames,
    saveOrderLogs,
    db,
    server,
});

process.on('SIGINT', gracefulShutdown);
process.on('SIGTERM', gracefulShutdown);
process.on('SIGUSR2', gracefulShutdown);

setupAccountingRoutes(app, { db });
setupPrintJobsRoutes(app, {
    db,
    baseDir: __dirname,
    printJobsService,
    printJobAlertsService,
    uploadPrintJobFile,
});

setupTicketsRoutes(app, {
    db,
    requireAuth,
    ticketsBroadcast,
});

const brakiApiReady = setupBrakiApiRoutes(app, {
    db,
    brakiBroadcast,
    baseDir: __dirname,
    printJobsService,
    requireAuth,
});

setupAuthRoutes(app, db);

setupUserSettingsRoutes(app, { db, requireAuth });

setupAnnouncementsRoutes(app, { db, announcementsBroadcast });

setupDepartmentNotificationsRoutes(app, { db, requireAuth });

setupProductsRoutes(app, { baseDir: __dirname, db, uploadNewProduct, requireAuth });

setupProjectsRoutes(app, { db, requireAuth });

setupProjectTasksRoutes(app, {
    db,
    requireAuth,
    projectsBroadcast,
    uploadTaskCommentImage,
});

Promise.all([databaseSchemaReady, warehouseApiReady, brakiApiReady])
    .then(() => {
        printJobAlertsService.start();
        server.listen(port, host, () => {
            console.log(`Server is running on http://${host}:${port}`);
            externalProductsSyncService.start();
        });
    })
    .catch((error) => {
        console.error('Failed to initialize database schema:', error);
        process.exitCode = 1;
    });
