function normalizeText(value) {
    return String(value || '').trim();
}

function getPublicBaseUrl(env) {
    const configuredUrl = normalizeText(
        env.WAREHOUSE_APP_URL
        || env.APP_BASE_URL
        || env.PUBLIC_BASE_URL
        || env.BASE_URL,
    );
    if (configuredUrl) return configuredUrl.replace(/\/+$/, '');

    const port = normalizeText(env.PORT || '3000');
    const host = normalizeText(env.HOST || 'localhost');
    const publicHost = !host || host === '0.0.0.0' || host === '::' ? 'localhost' : host;
    return `http://${publicHost}${port ? `:${port}` : ''}`;
}

function getWarehouseOrderUrl(env, warehouseOrderId) {
    const baseUrl = getPublicBaseUrl(env);
    return `${baseUrl}/dzialy/magazyn/warehouse-order-detail.html?id=${encodeURIComponent(warehouseOrderId)}`;
}

function getDepartmentLabel(order) {
    return order?.departmentName || order?.department || order?.departmentSlug || '-';
}

function getWarehouseOrderNumber(order) {
    return order?.sourceWarehouseOrderNumber || order?.warehouseOrderNumber || order?.warehouseOrderId || '-';
}

function getItemProductLabel(item) {
    return [item?.product?.skuCode, item?.product?.model].filter(Boolean).join(' - ')
        || item?.product?.skuCode
        || item?.product?.model
        || `Pozycja #${item?.id || '-'}`;
}

function mapErrorItem(item, env) {
    const warehouseOrderId = item?.warehouseOrderId || item?.warehouseOrder?.id;
    return {
        id: item?.id || '-',
        warehouseOrderId,
        warehouseOrderNumber: item?.warehouseOrder?.orderNumber || warehouseOrderId || '-',
        productLabel: getItemProductLabel(item),
        quantity: item?.quantity || 0,
        departmentName: item?.product?.department?.name || item?.product?.department?.slug || '-',
        reason: normalizeText(item?.errorReason) || 'Nie podano powodu błędu.',
        warehouseOrderUrl: getWarehouseOrderUrl(env, warehouseOrderId),
    };
}

function buildDepartmentReadyText(data) {
    return [
        `Dział ${data.departmentLabel} zgłosił ukończenie podzamówienia ${data.departmentOrderNumber}.`,
        `Zamówienie magazynowe: ${data.warehouseOrderNumber}.`,
        '',
        `Zobacz w magazynie: ${data.warehouseOrderUrl}`,
    ].join('\n');
}

function buildWarehouseItemErrorText(data) {
    return [
        `Pozycja zamówienia magazynowego ${data.warehouseOrderNumber} wpadła w błąd.`,
        `Pozycja: ${data.productLabel}`,
        `Dział: ${data.departmentName}`,
        `Ilość: ${data.quantity}`,
        `Powód błędu: ${data.reason}`,
        '',
        `Zobacz w magazynie: ${data.warehouseOrderUrl}`,
    ].join('\n');
}

function createWarehouseMailNotificationsService({ mailer, templates, env = process.env }) {
    function shouldSend() {
        return Boolean(mailer?.isConfigured?.());
    }

    async function sendMail(mail) {
        if (!shouldSend()) return { sent: false };
        await mailer.sendMail(mail);
        return { sent: true };
    }

    async function notifyDepartmentReady({ order }) {
        const warehouseOrderId = order?.sourceWarehouseOrderId || order?.warehouseOrderId;
        if (!warehouseOrderId) return { sent: false };

        const data = {
            departmentLabel: getDepartmentLabel(order),
            departmentOrderNumber: order?.name || order?.id || '-',
            warehouseOrderNumber: getWarehouseOrderNumber(order),
            warehouseOrderUrl: getWarehouseOrderUrl(env, warehouseOrderId),
        };

        return sendMail({
            subject: `Dział ${data.departmentLabel} ukończył podzamówienie ${data.departmentOrderNumber}`,
            text: buildDepartmentReadyText(data),
            html: await templates.render('department-ready-for-warehouse', data),
        });
    }

    async function notifyWarehouseItemError({ item }) {
        const warehouseOrderId = item?.warehouseOrderId || item?.warehouseOrder?.id;
        if (!warehouseOrderId) return { sent: false };

        const data = mapErrorItem(item, env);
        return sendMail({
            subject: `Błąd pozycji w zamówieniu magazynowym ${data.warehouseOrderNumber}`,
            text: buildWarehouseItemErrorText(data),
            html: await templates.render('warehouse-item-error', data),
        });
    }

    function notifyWarehouseItemErrorDetached({ item }) {
        notifyWarehouseItemError({ item }).catch((error) => {
            console.error('Warehouse item error mail failed:', error);
        });
    }

    return {
        notifyDepartmentReady,
        notifyWarehouseItemError,
        notifyWarehouseItemErrorDetached,
    };
}

module.exports = createWarehouseMailNotificationsService;
