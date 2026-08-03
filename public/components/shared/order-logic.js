// Shared Order Management Logic
// Depends on globals: SERVER_URL, tabName, ordersData (mutable), skuJsonList, osobaList
// Depends on functions: updatePaletaFilter, refreshTable, populateHistoryTable, populateSummaryTable, updateToDo, updateTotalOrderWeight, updateChart

function notifyProgressUpdate() {
    if (typeof ws !== 'undefined' && ws.readyState === WebSocket.OPEN) {
        ws.send(
            JSON.stringify({
                type: 'progress_update',
                tab: typeof tabName !== 'undefined' ? tabName : 'unknown',
                orders: typeof ordersData !== 'undefined' ? ordersData : [],
            }),
        );
    }
}

function buildDepartmentScopedUrl(url) {
    const departmentSlug =
        typeof DEPARTMENT_SLUG !== 'undefined' && DEPARTMENT_SLUG ? DEPARTMENT_SLUG : 'progi';
    const separator = String(url).includes('?') ? '&' : '?';
    return `${url}${separator}department=${encodeURIComponent(departmentSlug)}`;
}

function normalizeOrderSKU(value) {
    return String(value || '').trim();
}

function getOrderSourceSKU(row) {
    if (!row) return '';
    // TODO refactor: remove BOM fallbacks after all old orders/import templates are migrated to SKU.
    return normalizeOrderSKU(
        row.SKU ||
            row['Numer SKU'] ||
            row['Nr SKU'] ||
            row['Nr. SKU'] ||
            row.Bom ||
            row.BOM ||
            row['Numer BOM'] ||
            row['Nr BOM'] ||
            row['Nr. BOM'] ||
            row['SKU/BOM'],
    );
}

function findSKUCatalogItem(sku) {
    const normalizedSKU = normalizeOrderSKU(sku).toLowerCase();
    if (!normalizedSKU || typeof skuJsonList === 'undefined') return null;
    return (
        skuJsonList.find((item) => normalizeOrderSKU(item.SKU).toLowerCase() === normalizedSKU) ||
        null
    );
}

async function saveDates() {
    try {
        if (
            typeof blockEditWhenDepartmentOrderReady === 'function' &&
            blockEditWhenDepartmentOrderReady()
        ) {
            return;
        }

        const dateFromEl = document.getElementById('dateFrom');
        const dateToEl = document.getElementById('dateTo');
        if (!dateFromEl || !dateToEl) return;

        const dateFrom = dateFromEl.value;
        const dateTo = dateToEl.value;

        if (dateFrom && dateTo && new Date(dateTo) < new Date(dateFrom)) {
            alert('Data "do" nie może być wcześniejsza niż data "od".');
            dateToEl.value = '';
            return;
        }
        const datesData = { dateFrom, dateTo };
        const response = await fetch(
            buildDepartmentScopedUrl(`${SERVER_URL}/dates?tab=${encodeURIComponent(tabName)}`),
            {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(datesData),
            },
        );
        if (!response.ok) {
            throw new Error('Failed to save dates');
        }
        console.log(`Saved dates for ${tabName}:`, datesData);
        if (typeof updateToDo === 'function') updateToDo();
        if (typeof showSaveNotification === 'function') showSaveNotification(true);
    } catch (e) {
        console.error('Error in saveDates:', e);
        if (typeof showSaveNotification === 'function') showSaveNotification(false);
    }
}

function showSaveNotification(success, message = null) {
    if (window.AppToasts?.save) {
        window.AppToasts.save(success, message);
        return;
    }
    alert(message || (success ? 'Zapisano!' : 'Błąd zapisywania'));
}

async function saveData() {
    try {
        if (window.orderConflictWriteBlocked) {
            console.warn('Blocked full orders save because a conflict is waiting for reload.');
            showSaveNotification(false, 'Konflikt danych - najpierw pobierz aktualne dane');
            return false;
        }

        window.lastLocalOrdersMutationAt = Date.now();
        if (typeof hasUnsavedChanges !== 'undefined') hasUnsavedChanges = true;
        console.log('Saving data:', { ordersData });
        const response = await fetch(
            buildDepartmentScopedUrl(`${SERVER_URL}/orders?tab=${encodeURIComponent(tabName)}`),
            {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'X-Client-Id': window.orderPageClientId || '',
                },
                body: JSON.stringify(ordersData),
            },
        );

        if (!response.ok) throw new Error(`B\u0142\u0105d zapisywania orders: ${response.status}`);

        if (typeof hasUnsavedChanges !== 'undefined') hasUnsavedChanges = false;
        console.log(`Saved data for ${tabName}`);
        showSaveNotification(true);
        if (typeof notifyProgressUpdate === 'function') notifyProgressUpdate();
        return true;
    } catch (e) {
        console.error('Error in saveData:', e);
        if (typeof hasUnsavedChanges !== 'undefined') hasUnsavedChanges = false;
        showSaveNotification(false);
        return false;
    }
}

// ============================================
// DELTA UPDATE FUNCTIONS (Patch single field)
// ============================================

function getFreshOrderTimestamp(orderId, fallbackTimestamp = null) {
    let freshTimestamp = fallbackTimestamp ? Number(fallbackTimestamp) : null;

    if (typeof ordersData !== 'undefined') {
        const order = ordersData.find((o) => o && o.id === orderId);
        const localTimestamp = order?.lastModified ? Number(order.lastModified) : null;

        if (localTimestamp && (!freshTimestamp || localTimestamp > freshTimestamp)) {
            freshTimestamp = localTimestamp;
        }
    }

    return freshTimestamp;
}

// Patch only a single field - prevents overwrites in multi-user scenarios
async function patchField(orderId, field, value, timestamp = null) {
    if (!orderId || !field) {
        console.error('patchField: Missing orderId or field');
        return false;
    }

    window.orderPatchQueues = window.orderPatchQueues || new Map();

    const queueKey = `${tabName}:${orderId}`;
    const previousPatch = window.orderPatchQueues.get(queueKey) || Promise.resolve();
    const currentPatch = previousPatch
        .catch(() => {})
        .then(() => patchFieldRequest(orderId, field, value, timestamp));

    window.orderPatchQueues.set(queueKey, currentPatch);

    try {
        return await currentPatch;
    } finally {
        if (window.orderPatchQueues.get(queueKey) === currentPatch) {
            window.orderPatchQueues.delete(queueKey);
        }
    }
}

async function patchFieldRequest(orderId, field, value, timestamp = null) {
    // Use the newest local timestamp, including the one returned by a previous queued patch.
    let baseTimestamp = getFreshOrderTimestamp(orderId, timestamp);

    try {
        const response = await fetch(buildDepartmentScopedUrl(`${SERVER_URL}/api/patch-order`), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                department:
                    typeof DEPARTMENT_SLUG !== 'undefined' && DEPARTMENT_SLUG
                        ? DEPARTMENT_SLUG
                        : 'progi',
                tab: tabName,
                orderId: orderId,
                field: field,
                value: value,
                timestamp: baseTimestamp,
                clientId: window.orderPageClientId || null,
            }),
        });

        if (response.status === 409) {
            const conflict = await response.json();
            const localOrder =
                typeof ordersData !== 'undefined'
                    ? ordersData.find((order) => order && order.id === orderId)
                    : null;
            if (String(conflict.serverValue ?? '') === String(value ?? '')) {
                if (localOrder) {
                    localOrder[field] = value;
                    if (conflict.serverTimestamp) {
                        localOrder.lastModified = conflict.serverTimestamp;
                    }
                }
                console.log(`Ignored stale self-conflict for ${field} on ${orderId}`);
                return true;
            }

            console.warn(`Conflict for ${field} on ${orderId}:`, conflict);
            window.orderConflictWriteBlocked = true;
            window.orderConflictLocks = window.orderConflictLocks || new Map();
            window.orderConflictLocks.set(`${tabName}:${orderId}:${field}`, {
                orderId,
                field,
                serverTimestamp: conflict.serverTimestamp || Date.now(),
            });

            // If global handleConflict exists (in index.html), use it
            if (typeof window.handleConflict === 'function') {
                if (window.handleConflict(orderId, field, value, conflict) === true) {
                    return true;
                }
            } else {
                if (
                    await confirm(
                        `Konflikt! Ktoś inny zmienił to pole na: "${conflict.serverValue}". Czy chcesz odświeżyć stronę, aby pobrać aktualne dane?`,
                    )
                ) {
                    location.reload();
                } else if (typeof loadData === 'function') {
                    setTimeout(loadData, 1000);
                }
            }
            return false;
        }

        if (!response.ok) {
            throw new Error(`Patch failed: ${response.status}`);
        }

        const result = await response.json();
        console.log(`Patched ${field} for ${orderId}:`, result);

        // Update local timestamp
        if (result.serverTimestamp && typeof ordersData !== 'undefined') {
            const order = ordersData.find((o) => o.id === orderId);
            if (order) {
                order.lastModified = result.serverTimestamp;
                if (result.item && typeof result.item === 'object') {
                    Object.assign(order, result.item);
                }
            }
        }

        showSaveNotification(true, 'Zapisano!');
        return true;
    } catch (e) {
        console.error('Error in patchField:', e);
        showSaveNotification(false, 'Błąd zapisywania');
        return false;
    }
}

// Update a single table cell without refreshing the entire table
function updateTableCell(orderId, field, value) {
    const row = document.querySelector(`tr[data-order-id="${orderId}"]`);
    if (!row) {
        console.log(`Row for ${orderId} not found`);
        return false;
    }

    const fieldMap = {
        Uwagi: 'uwagi',
        Wymiar: 'wymiar',
        Status: 'status',
        Osoba: 'osoba',
        Paleta: 'paleta',
        'Data Gotowe': 'data-gotowe',
    };

    const dataField = fieldMap[field] || field.toLowerCase();
    const cell =
        row.querySelector(`[data-field="${dataField}"]`) ||
        row.querySelector(`.editable-${dataField}`);

    if (cell) {
        if (cell.classList.contains('editing') || cell.querySelector('input, textarea, select')) {
            console.log(`Skipping update for ${field} - user is editing`);
            return false;
        }

        if (cell.tagName === 'SELECT') {
            cell.value = value;
        } else {
            cell.textContent = value || '';
        }

        cell.classList.add('cell-updated');
        setTimeout(() => cell.classList.remove('cell-updated'), 1500);

        return true;
    }

    return false;
}

// Handle delta updates from WebSocket
function handleDeltaUpdate(data) {
    if (!data || !data.orderId || !data.field) return;

    const order = ordersData.find((o) => o && o.id === data.orderId);
    if (order) {
        order[data.field] = data.value;
        console.log(`Delta: Updated ${data.field} for ${data.orderId} by ${data.modifiedBy}`);
    }

    updateTableCell(data.orderId, data.field, data.value);
}
