const nodemailer = require('nodemailer');

function serviceError(status, message) {
    const error = new Error(message);
    error.status = status;
    return error;
}

function parseBoolean(value) {
    return ['1', 'true', 'yes', 'on'].includes(String(value || '').trim().toLowerCase());
}

function normalizeRecipients(recipients) {
    if (Array.isArray(recipients)) return recipients.map(String).map((item) => item.trim()).filter(Boolean);
    return String(recipients || '')
        .split(/[;,]/)
        .map((item) => item.trim())
        .filter(Boolean);
}

function createSmtpMailer(env = process.env) {
    const config = {
        host: String(env.SMTP_HOST || '').trim(),
        port: Number.parseInt(env.SMTP_PORT || '587', 10),
        secure: parseBoolean(env.SMTP_SECURE),
        requireTls: parseBoolean(env.SMTP_REQUIRE_TLS),
        user: String(env.SMTP_USER || '').trim(),
        password: String(env.SMTP_PASSWORD || '').trim(),
        from: String(env.SMTP_FROM || '').trim(),
        timeoutMs: Number.parseInt(env.SMTP_TIMEOUT_MS || '15000', 10),
    };

    const recipients = normalizeRecipients(env.PRINT_JOB_ALERT_RECIPIENTS);

    function getMissingConfiguration() {
        return [
            !config.host && 'SMTP_HOST',
            !config.port && 'SMTP_PORT',
            !config.from && 'SMTP_FROM',
            !recipients.length && 'PRINT_JOB_ALERT_RECIPIENTS',
        ].filter(Boolean);
    }

    function createTransporter() {
        const auth =
            config.user || config.password
                ? {
                      user: config.user,
                      pass: config.password,
                  }
                : undefined;

        return nodemailer.createTransport({
            host: config.host,
            port: config.port,
            secure: config.secure,
            requireTLS: config.requireTls,
            auth,
            connectionTimeout: config.timeoutMs,
            greetingTimeout: config.timeoutMs,
            socketTimeout: config.timeoutMs,
        });
    }

    async function sendMail({ to = recipients, subject, text, html }) {
        const missing = getMissingConfiguration();
        if (missing.length) {
            throw serviceError(400, `Brak konfiguracji mailingu: ${missing.join(', ')}`);
        }

        const normalizedTo = normalizeRecipients(to);
        if (!normalizedTo.length) throw serviceError(400, 'Brak odbiorców maila');

        await createTransporter().sendMail({
            from: config.from,
            to: normalizedTo,
            subject,
            text,
            html,
        });

        return { recipients: normalizedTo };
    }

    return {
        getMissingConfiguration,
        isConfigured: () => getMissingConfiguration().length === 0,
        recipients,
        sendMail,
    };
}

module.exports = createSmtpMailer;
