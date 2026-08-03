const crypto = require('crypto');
const {
    SHORTAGE_STATUS,
    PRINT_JOB_STATUS,
    toPrintJobStatusCode,
} = require('../../../shared/constants/statuses.constants');
const {
    STATUS_SCOPE,
    createWorkflowStatusesService,
    getStatusCode,
    getStatusLabel,
} = require('../../statuses/workflow-statuses.service');
const createRelationalBrakiShortagesService = require('../../braki/services/relational-braki-shortages.service');

const PRINT_SIZES = new Set(['small', 'medium', 'large']);

function toBoolean(value) {
    return value === true || value === 1 || value === '1' || value === 'true';
}

function serviceError(status, message, cause) {
    const error = new Error(message);
    error.status = status;
    error.cause = cause;
    return error;
}

function parsePayload(payload) {
    if (!payload) return null;
    try {
        return JSON.parse(payload);
    } catch (error) {
        return null;
    }
}

function mapJob(job) {
    return {
        id: job.id,
        departmentId: job.departmentId,
        departmentSlug: job.department?.slug,
        departmentName: job.department?.name,
        printClientId: job.printClientId,
        printClientName: job.printClient?.name || null,
        claimedByClientId: job.claimedByClientId,
        claimedByClientName: job.claimedByClient?.name || null,
        skuCode: job.skuCode,
        productName: job.productName,
        quantity: job.quantity,
        isColor: Boolean(job.isColor),
        printSize: job.printSize || 'medium',
        filePath: job.filePath || null,
        status: getStatusCode(job),
        statusLabel: getStatusLabel(job),
        statusColor: job.workflowStatus?.color || null,
        payload: parsePayload(job.payload),
        claimedAt: job.claimedAt,
        completedAt: job.completedAt,
        createdAt: job.createdAt,
        updatedAt: job.updatedAt,
    };
}

function mapClient(client, counts = {}) {
    return {
        id: client.id,
        name: client.name,
        apiKey: client.apiKey,
        active: Boolean(client.active),
        createdAt: client.createdAt,
        updatedAt: client.updatedAt,
        department: {
            id: client.departmentId,
            slug: client.department?.slug,
            name: client.department?.name,
            active: Boolean(client.department?.active),
        },
        jobsCount: counts.jobsCount || 0,
        pendingCount: counts.pendingCount || 0,
        claimedCount: counts.claimedCount || 0,
        completedCount: counts.completedCount || 0,
        failedCount: counts.failedCount || 0,
    };
}

function createPrintJobsService({ db, ordersBroadcast }) {
    const prisma = db.prisma;
    const workflowStatusesService = createWorkflowStatusesService({ db });
    const relationalBrakiShortagesService = createRelationalBrakiShortagesService({ db });

    function generateApiKey() {
        return `print_${crypto.randomBytes(18).toString('hex')}`;
    }

    async function resolveProductName(departmentId, skuCode) {
        const normalizedSKU = String(skuCode || '').trim();
        if (!normalizedSKU) return { productName: '', skuLookupWarning: null };

        try {
            const product = await prisma.product.findUnique({
                where: { skuCode: normalizedSKU },
                select: { model: true },
            });
            return {
                productName: product?.model || normalizedSKU,
                skuLookupWarning: null,
            };
        } catch (error) {
            console.error('Print jobs: failed to read product data:', error);
            return {
                productName: normalizedSKU,
                skuLookupWarning: {
                    code: 'SKU_LOOKUP_FAILED',
                    departmentId,
                    message: error.message,
                },
            };
        }
    }

    async function getClientByApiKey(apiKey) {
        if (!apiKey) return null;
        return prisma.printClient.findFirst({
            where: {
                apiKey,
                active: 1,
                department: { active: 1 },
            },
            include: {
                department: true,
            },
        });
    }

    function getJobInclude() {
        return {
            department: true,
            printClient: { select: { name: true } },
            claimedByClient: { select: { name: true } },
            workflowStatus: true,
        };
    }

    async function getClientCounts(clientId) {
        const statuses = await workflowStatusesService.listStatuses({
            scope: STATUS_SCOPE.PRINT_JOB,
        });
        const statusById = new Map(statuses.map((status) => [status.id, status.code]));
        const rows = await prisma.printJob.groupBy({
            by: ['statusId'],
            where: { claimedByClientId: Number(clientId) },
            _count: { id: true },
        });

        const counts = {
            jobsCount: 0,
            pendingCount: 0,
            claimedCount: 0,
            completedCount: 0,
            failedCount: 0,
        };
        rows.forEach((row) => {
            const status = statusById.get(row.statusId);
            counts.jobsCount += row._count.id;
            if (status === PRINT_JOB_STATUS.PENDING) counts.pendingCount = row._count.id;
            if (status === PRINT_JOB_STATUS.CLAIMED) counts.claimedCount = row._count.id;
            if (status === PRINT_JOB_STATUS.COMPLETED) counts.completedCount = row._count.id;
            if (status === PRINT_JOB_STATUS.FAILED) counts.failedCount = row._count.id;
        });
        return counts;
    }

    async function listDepartments() {
        const departments = await prisma.department.findMany({
            include: {
                _count: {
                    select: {
                        printClients: { where: { active: 1 } },
                    },
                },
            },
            orderBy: { name: 'asc' },
        });
        return departments.map((department) => ({
            id: department.id,
            slug: department.slug,
            name: department.name,
            active: Boolean(department.active),
            clientsCount: department._count.printClients || 0,
        }));
    }

    async function listStatuses() {
        return workflowStatusesService.listStatuses({ scope: STATUS_SCOPE.PRINT_JOB });
    }

    async function listClients() {
        const clients = await prisma.printClient.findMany({
            where: { active: 1 },
            include: { department: true },
            orderBy: [{ department: { name: 'asc' } }, { name: 'asc' }],
        });
        const counts = await Promise.all(clients.map((client) => getClientCounts(client.id)));
        return clients.map((client, index) => mapClient(client, counts[index]));
    }

    async function getClient(clientId) {
        const client = await prisma.printClient.findUnique({
            where: { id: Number(clientId) },
            include: { department: true },
        });
        if (!client) return null;
        return mapClient(client, await getClientCounts(client.id));
    }

    async function deleteClient(clientId) {
        const client = await prisma.printClient.findUnique({
            where: { id: Number(clientId) },
            select: { id: true },
        });
        if (!client) return null;

        await prisma.printClient.update({
            where: { id: client.id },
            data: { active: 0 },
        });
        return { success: true };
    }

    async function createClient({ departmentId, name }) {
        if (!departmentId) throw serviceError(400, 'departmentId is required');

        const department = await prisma.department.findFirst({
            where: { id: Number(departmentId), active: 1 },
            select: { id: true, name: true },
        });
        if (!department) throw serviceError(404, 'Department not found');

        const clientName = String(name || `${department.name} print`).trim();
        const client = await prisma.printClient.create({
            data: {
                departmentId: department.id,
                name: clientName,
                apiKey: generateApiKey(),
                active: 1,
            },
        });
        return getClient(client.id);
    }

    async function listJobs({ departmentId, clientId } = {}) {
        const where = {};
        if (departmentId) where.departmentId = Number(departmentId);
        if (clientId) where.claimedByClientId = Number(clientId);

        const jobs = await prisma.printJob.findMany({
            where,
            include: getJobInclude(),
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        });
        return jobs.map(mapJob);
    }

    async function listJobsForClient(clientId) {
        return listJobs({ clientId });
    }

    async function getJob(jobId) {
        const job = await prisma.printJob.findUnique({
            where: { id: Number(jobId) },
            include: getJobInclude(),
        });
        return job ? mapJob(job) : null;
    }

    async function createJob({
        departmentId,
        printClientId,
        skuCode,
        quantity,
        productName,
        filePath,
        isColor,
        printSize,
        payload,
    }) {
        const normalizedSKU = String(skuCode || '').trim();
        const normalizedFilePath = String(filePath || '').trim();
        const normalizedQuantity = normalizedFilePath && !quantity ? 1 : Number.parseInt(quantity, 10);
        const normalizedPrintSize = String(printSize || 'medium')
            .trim()
            .toLowerCase();

        if (!departmentId) throw serviceError(400, 'departmentId is required');
        if (!normalizedSKU && !normalizedFilePath) {
            throw serviceError(400, 'skuCode or filePath is required');
        }
        if (!Number.isFinite(normalizedQuantity) || normalizedQuantity <= 0) {
            throw serviceError(400, 'quantity must be greater than 0');
        }
        if (!PRINT_SIZES.has(normalizedPrintSize)) {
            throw serviceError(400, 'printSize must be one of: small, medium, large');
        }

        const department = await prisma.department.findFirst({
            where: { id: Number(departmentId), active: 1 },
            select: { id: true, slug: true, name: true },
        });
        if (!department) throw serviceError(404, 'Department not found');

        const providedProductName = String(productName || '').trim();
        const skuLookup = !normalizedSKU
            ? { productName: providedProductName || 'Plik do druku', skuLookupWarning: null }
            : providedProductName
            ? { productName: providedProductName, skuLookupWarning: null }
            : await resolveProductName(department.id, normalizedSKU);
        const jobPayload = skuLookup.skuLookupWarning
            ? {
                  ...(payload && typeof payload === 'object' && !Array.isArray(payload)
                      ? payload
                      : {}),
                  skuLookupWarning: skuLookup.skuLookupWarning,
              }
            : payload;

        const legacyClient = printClientId
            ? { id: Number(printClientId) }
            : await prisma.printClient.findFirst({
                  where: { departmentId: department.id, active: 1 },
                  orderBy: { id: 'asc' },
                  select: { id: true },
              });

        const job = await prisma.printJob.create({
            data: {
                departmentId: department.id,
                printClientId: legacyClient?.id || null,
                skuCode: normalizedSKU || null,
                productName: skuLookup.productName,
                quantity: normalizedQuantity,
                isColor: toBoolean(isColor) ? 1 : 0,
                printSize: normalizedPrintSize,
                filePath: normalizedFilePath || null,
                statusId: await workflowStatusesService.resolveStatusId(
                    prisma,
                    STATUS_SCOPE.PRINT_JOB,
                    PRINT_JOB_STATUS.PENDING,
                ),
                payload: jobPayload ? JSON.stringify(jobPayload) : null,
            },
            select: { id: true },
        });
        return getJob(job.id);
    }

    async function createJobForDepartmentSlug(
        departmentSlug,
        { skuCode, quantity, productName, isColor, printSize, payload },
    ) {
        const department = await prisma.department.findFirst({
            where: { slug: departmentSlug, active: 1 },
            select: { id: true },
        });
        if (!department) throw serviceError(404, 'Department not found');

        return createJob({
            departmentId: department.id,
            skuCode,
            quantity,
            productName,
            isColor,
            printSize,
            payload,
        });
    }

    async function claimJobs(apiKey) {
        const client = await getClientByApiKey(apiKey);
        if (!client) throw serviceError(401, 'Invalid API key');

        const pendingStatusId = await workflowStatusesService.resolveStatusId(
            prisma,
            STATUS_SCOPE.PRINT_JOB,
            PRINT_JOB_STATUS.PENDING,
        );
        const claimedStatusId = await workflowStatusesService.resolveStatusId(
            prisma,
            STATUS_SCOPE.PRINT_JOB,
            PRINT_JOB_STATUS.CLAIMED,
        );

        const pendingJobs = await prisma.printJob.findMany({
            where: {
                departmentId: client.departmentId,
                statusId: pendingStatusId,
            },
            orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
            select: { id: true },
        });
        const jobIds = pendingJobs.map((job) => job.id);

        if (jobIds.length) {
            await prisma.printJob.updateMany({
                where: {
                    id: { in: jobIds },
                    statusId: pendingStatusId,
                },
                data: {
                    statusId: claimedStatusId,
                    claimedByClientId: client.id,
                    claimedAt: new Date(),
                },
            });
        }

        const jobs = await Promise.all(jobIds.map((jobId) => getJob(jobId)));
        return {
            success: true,
            client: {
                id: client.id,
                name: client.name,
                department: client.department.name,
                departmentSlug: client.department.slug,
            },
            count: jobs.filter(Boolean).length,
            jobs: jobs.filter(Boolean),
        };
    }

    function getSsShortageCompletionData(job, completedByName) {
        const payload = job?.payload && typeof job.payload === 'object' ? job.payload : {};
        const shortageId = String(payload.shortageId || '').trim();
        if (!shortageId || job.departmentSlug !== 'ss') return null;

        const completedAt = Date.now();
        return {
            shortageId,
            tab: 'braki_orders_ss',
            order: {
                id: shortageId,
                shortageId,
                orderId: payload.orderId || shortageId,
                Nazwa: job.productName || '',
                Model: job.productName || '',
                SKU: job.skuCode || '',
                Sztuki: job.quantity || 1,
                StatusCode: SHORTAGE_STATUS.DONE,
                Status: 'Gotowe',
                'Data Gotowe': new Date(completedAt).toISOString(),
                'Gotowe przez': completedByName,
                archivedAtTimestamp: completedAt,
                department: 'ss',
            },
        };
    }

    async function archiveSsShortageForCompletedJob(job, client) {
        const completedByName =
            String(client?.name || '').trim() ||
            String(job.claimedByClientName || '').trim() ||
            'System druku';
        const completion = getSsShortageCompletionData(job, completedByName);
        if (!completion) return;

        const archivedShortage = await relationalBrakiShortagesService.markArchived({
            shortageId: completion.shortageId,
            departmentSlug: 'ss',
            order: completion.order,
        });
        if (!archivedShortage) return;

        const event = {
            type: 'order_archived',
            tab: completion.tab,
            archiveTable: 'braki_archive_orders',
            orderId: completion.shortageId,
            order: completion.order,
        };
        ordersBroadcast?.broadcastViewUpdate?.('ss-braki', completion.tab, event);
        ordersBroadcast?.broadcastViewUpdate?.('braki-archive', 'braki_archive_orders', event);
        ordersBroadcast?.broadcastMessage?.({
            type: 'statusUpdate',
            tab: completion.tab,
            orderId: completion.shortageId,
            value: 'Gotowe',
            timestamp: completion.order.archivedAtTimestamp,
            department: 'ss',
        });
        ordersBroadcast?.broadcastDepartmentNotification?.({
            type: 'shortage_completed',
            department: 'ss',
            completedBy: completedByName,
            productLabel: completion.order.SKU || completion.order.Nazwa || completion.shortageId,
            message: `Brak produktu ${completion.order.SKU || completion.order.Nazwa || completion.shortageId} został ukończony i przeniesiony do archiwum przez użytkownika ${completedByName}.`,
            shortage: {
                id: completion.shortageId,
                skuCode: completion.order.SKU || '',
                model: completion.order.Nazwa || '',
            },
            order: completion.order,
        });
    }

    async function updateJobStatus({ jobId, status, apiKey }) {
        const statusCode = toPrintJobStatusCode(status);
        if (!statusCode) throw serviceError(400, 'Invalid job status');

        let client = null;
        if (apiKey) {
            client = await getClientByApiKey(apiKey);
            if (!client) throw serviceError(401, 'Invalid API key');
        }

        const existingJob = await getJob(jobId);
        if (!existingJob) throw serviceError(404, 'Job not found');
        if (client && existingJob.claimedByClientId !== client.id) {
            throw serviceError(403, 'Zadanie druku nie należy do tego klienta');
        }

        const shouldArchiveSsShortage =
            statusCode === PRINT_JOB_STATUS.COMPLETED &&
            existingJob.status !== PRINT_JOB_STATUS.COMPLETED &&
            existingJob.departmentSlug === 'ss';

        const data = {
            statusId: await workflowStatusesService.resolveStatusId(
                prisma,
                STATUS_SCOPE.PRINT_JOB,
                statusCode,
            ),
        };
        if (statusCode === PRINT_JOB_STATUS.COMPLETED) data.completedAt = new Date();
        if (statusCode === PRINT_JOB_STATUS.CLAIMED) data.claimedAt = new Date();

        await prisma.printJob.update({
            where: { id: Number(jobId) },
            data,
        });
        if (shouldArchiveSsShortage) {
            await archiveSsShortageForCompletedJob(existingJob, client);
        }

        return getJob(jobId);
    }

    return {
        claimJobs,
        createClient,
        deleteClient,
        createJob,
        createJobForDepartmentSlug,
        getClient,
        listClients,
        listDepartments,
        listJobs,
        listJobsForClient,
        listStatuses,
        updateJobStatus,
    };
}

module.exports = createPrintJobsService;
