const FIFTEEN_MINUTES_MS = 15 * 60 * 1000;
const DEFAULT_CHECK_INTERVAL_MS = 5 * 60 * 1000;

function parsePositiveInteger(value, fallback) {
    const parsed = Number.parseInt(value, 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function formatDate(date) {
    if (!date) return '-';
    return new Intl.DateTimeFormat('pl-PL', {
        dateStyle: 'short',
        timeStyle: 'medium',
        timeZone: 'Europe/Warsaw',
    }).format(new Date(date));
}

function formatDuration(ms) {
    const minutes = Math.max(1, Math.floor(ms / 60000));
    const hours = Math.floor(minutes / 60);
    const remainingMinutes = minutes % 60;
    if (!hours) return `${minutes} min`;
    if (!remainingMinutes) return `${hours} godz.`;
    return `${hours} godz. ${remainingMinutes} min`;
}

function mapJob(job, now) {
    return {
        id: job.id,
        departmentName: job.department?.name || '-',
        skuCode: job.skuCode,
        productName: job.productName || '-',
        quantity: job.quantity,
        createdAt: job.createdAt,
        waitingMs: now.getTime() - new Date(job.createdAt).getTime(),
    };
}

function mapJobForTemplate(job) {
    return {
        ...job,
        createdAtLabel: formatDate(job.createdAt),
        waitingLabel: formatDuration(job.waitingMs),
    };
}

function getJobsLabel(count) {
    return count === 1 ? 'job' : 'jobów';
}

function buildAlertText(jobs) {
    return [
        'W kolejce druku są joby, które czekają na pobranie przez drukarkę dłużej niż 15 minut.',
        '',
        ...jobs.map(
            (job) =>
                `#${job.id} | ${job.departmentName} | ${job.skuCode} | ${job.productName} | ilość: ${job.quantity} | czeka: ${formatDuration(job.waitingMs)} | utworzono: ${formatDate(job.createdAt)}`,
        ),
    ].join('\n');
}

function createPrintJobAlertsService({ db, mailer, templates, env = process.env }) {
    const prisma = db.prisma;
    const thresholdMs = parsePositiveInteger(env.PRINT_JOB_ALERT_THRESHOLD_MS, FIFTEEN_MINUTES_MS);
    const intervalMs = parsePositiveInteger(env.PRINT_JOB_ALERT_CHECK_INTERVAL_MS, DEFAULT_CHECK_INTERVAL_MS);
    const enabled = String(env.PRINT_JOB_ALERTS_ENABLED || 'true').toLowerCase() !== 'false';
    const notifiedJobIds = new Set();
    let timer = null;
    let checkInProgress = false;

    async function listStalePendingJobs(now = new Date()) {
        const cutoff = new Date(now.getTime() - thresholdMs);
        const jobs = await prisma.printJob.findMany({
            where: {
                workflowStatus: {
                    is: {
                        scope: 'print_job',
                        code: 'PENDING',
                    },
                },
                createdAt: { lte: cutoff },
            },
            include: { department: { select: { name: true } } },
            orderBy: [
                { createdAt: 'asc' },
                { id: 'asc' },
            ],
        });
        return jobs.map((job) => mapJob(job, now));
    }

    async function sendStaleJobsAlert(jobs) {
        if (!jobs.length) return { sent: false, count: 0 };
        const html = await templates.render('stale-print-jobs-alert', {
            jobs: jobs.map(mapJobForTemplate),
            jobsCount: jobs.length,
            jobsLabel: getJobsLabel(jobs.length),
        });

        await mailer.sendMail({
            subject: `Alert: ${jobs.length} ${getJobsLabel(jobs.length)} druku czeka ponad 15 minut`,
            text: buildAlertText(jobs),
            html,
        });

        jobs.forEach((job) => notifiedJobIds.add(job.id));
        return { sent: true, count: jobs.length };
    }

    async function checkStaleJobs() {
        if (!enabled || checkInProgress || !mailer.isConfigured()) return { sent: false, count: 0 };

        checkInProgress = true;
        try {
            const staleJobs = await listStalePendingJobs();
            const staleIds = new Set(staleJobs.map((job) => job.id));
            [...notifiedJobIds].forEach((jobId) => {
                if (!staleIds.has(jobId)) notifiedJobIds.delete(jobId);
            });

            const jobsToNotify = staleJobs.filter((job) => !notifiedJobIds.has(job.id));
            return sendStaleJobsAlert(jobsToNotify);
        } catch (error) {
            console.error('Print job alert check failed:', error);
            return { sent: false, count: 0, error: error.message };
        } finally {
            checkInProgress = false;
        }
    }

    async function sendTestMail() {
        await mailer.sendMail({
            subject: 'Test mailingu kolejki druku',
            text: 'To jest testowy mail z panelu administratora. Konfiguracja SMTP działa poprawnie.',
            html: await templates.render('test-print-job-mail'),
        });

        return { success: true, recipients: mailer.recipients };
    }

    function start() {
        if (!enabled || timer) return;
        timer = setInterval(checkStaleJobs, intervalMs);
        if (typeof timer.unref === 'function') timer.unref();
        setTimeout(checkStaleJobs, 30000).unref?.();
    }

    return {
        checkStaleJobs,
        isConfigured: mailer.isConfigured,
        sendTestMail,
        start,
    };
}

module.exports = createPrintJobAlertsService;
