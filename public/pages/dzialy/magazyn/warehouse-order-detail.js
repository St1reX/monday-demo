(function () {
    const SERVER_URL = window.SERVER_URL || '';
    const COLLECTED_STATUS = 'COLLECTED';
    const NOT_COLLECTED_STATUS = 'NOT_COLLECTED';
    const ERROR_STATUS = 'ERROR';
    const READY_FOR_COLLECTION_STATUS = 'READY_FOR_COLLECTION';
    const PRODUCTION_SHORTAGES_STATUS = 'IN_PRODUCTION_SHORTAGES';
    const WAITING_FOR_TRANSPORT_STATUS = 'WAITING_FOR_TRANSPORT';
    const SHIPPED_STATUS = 'SHIPPED';
    const state = {
        orderId: new URLSearchParams(window.location.search).get('id'),
        archiveMode: new URLSearchParams(window.location.search).has('archived'),
        order: null,
        orderStatuses: [],
        itemStatuses: [],
        itemFilters: {
            search: '',
            department: '',
            status: '',
            sort: 'sortOrder',
        },
        activeTab: 'items',
        loading: false,
    };

    const elements = {};
    const recentSocketToastKeys = new Map();

    function getElement(id) {
        return document.getElementById(id);
    }

    function cacheElements() {
        elements.detailRoot = getElement('detailRoot');
        elements.pageTitle = getElement('pageTitle');
        elements.pageSubtitle = getElement('pageSubtitle');
        elements.refreshBtn = getElement('refreshBtn');
        elements.archiveModal = getElement('archiveModal');
        elements.cancelArchiveBtn = getElement('cancelArchiveBtn');
        elements.confirmArchiveBtn = getElement('confirmArchiveBtn');

        elements.smallOrderBackwardStatusModal = getElement('smallOrderBackwardStatusModal');
        elements.closeSmallOrderBackwardStatusModalBtn = getElement(
            'closeSmallOrderBackwardStatusModalBtn',
        );
    }

    function icon(name) {
        return `<i data-lucide="${name}" class="icon"></i>`;
    }

    function refreshIcons() {
        if (window.lucide) window.lucide.createIcons();
    }

    function escapeHtml(value) {
        return String(value ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    }

    function eventDepartmentName(data) {
        return data?.departmentName || data?.department || '-';
    }

    function isOwnSocketEvent(data) {
        if (data?.type === 'warehouse_order_item_completed') return false;
        const clientId = window.appSocketClient?.getClientId?.();
        return Boolean(
            clientId && data?.sourceClientId && String(data.sourceClientId) === String(clientId),
        );
    }

    function formatDateTime(value) {
        if (!value) return '-';
        const date = new Date(value);
        if (Number.isNaN(date.getTime())) return '-';
        return date.toLocaleString('pl-PL', {
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
        });
    }

    function formatDate(value) {
        if (!value) return '-';
        const date = new Date(value);
        if (Number.isNaN(date.getTime())) return '-';
        return date.toLocaleDateString('pl-PL', {
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
        });
    }

    function deadlineState(value) {
        if (!value) return { label: 'Brak terminu', tone: 'muted' };
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const deadline = new Date(value);
        deadline.setHours(0, 0, 0, 0);
        const diffDays = Math.ceil((deadline - today) / 86400000);
        if (diffDays < 0) return { label: `Po terminie ${Math.abs(diffDays)} dni`, tone: 'danger' };
        if (diffDays === 0) return { label: 'Termin dzisiaj', tone: 'warning' };
        if (diffDays <= 3) return { label: `Zostało ${diffDays} dni`, tone: 'warning' };
        return { label: `Zostało ${diffDays} dni`, tone: 'ok' };
    }

    function statusMeta(code, collection) {
        return collection.find((entry) => entry.code === code) || null;
    }

    function statusLabel(code, collection) {
        const meta = statusMeta(code, collection);
        return meta?.label || meta?.name || code || '-';
    }

    function statusColor(code, collection) {
        return statusMeta(code, collection)?.color || '#607086';
    }

    function statusPill(code, collection) {
        return `
            <span class="status-pill" style="background:${escapeHtml(statusColor(code, collection))}">
                ${escapeHtml(statusLabel(code, collection))}
            </span>
        `;
    }

    function isOrderReadOnly() {
        return Boolean(
            state.archiveMode || state.order?.archivedAt || state.order?.status === SHIPPED_STATUS,
        );
    }

    function isSmallOrder() {
        return (
            String(state.order?.orderType || '').toUpperCase() === 'SMALL' ||
            Boolean(state.order?.isSmallOrder)
        );
    }

    function isStatusMovingBackward(currentStatus, requestedStatus) {
        const currentIndex = state.orderStatuses.findIndex(
            (status) => status.code === currentStatus,
        );

        const requestedIndex = state.orderStatuses.findIndex(
            (status) => status.code === requestedStatus,
        );

        if (currentIndex === -1 || requestedIndex === -1) {
            return false;
        }

        return requestedIndex < currentIndex;
    }

    function canEditWarehouseItemStatuses() {
        return [READY_FOR_COLLECTION_STATUS, 'COLLECTING'].includes(state.order?.status);
    }

    function departmentProgress() {
        return Array.isArray(state.order?.departmentProgress) ? state.order.departmentProgress : [];
    }

    async function confirmStatusChange(message, options = {}) {
        if (window.AppToasts?.confirm) {
            return window.AppToasts.confirm(message, options);
        }
        return window.confirm(message);
    }

    async function canSaveStatus(status) {
        if (isSmallOrder() && status === PRODUCTION_SHORTAGES_STATUS) {
            return confirmStatusChange(
                'Czy na pewno wysłać braki z tego zamówienia do realizacji na produkcję poszczególnych działów?',
                {
                    title: 'Wysłać braki do produkcji?',
                    confirmText: 'Tak, wyślij braki',
                    cancelText: 'Anuluj',
                    variant: 'warning',
                },
            );
        }
        return true;
    }

    function progressPercent(done, total) {
        if (!total) return 0;
        return Math.max(0, Math.min(100, Math.round((done / total) * 100)));
    }

    function departmentReadyBadge(department) {
        const ready = Boolean(department?.isReadyForWarehouse);
        return `
            <span class="department-progress-badge ${ready ? 'ready' : 'not-ready'}">
                ${ready ? 'Gotowe' : 'Niegotowe'}
            </span>
        `;
    }

    async function fetchJson(url, options = {}) {
        const clientId = window.appSocketClient?.getClientId?.() || '';
        const response = await fetch(`${SERVER_URL}${url}`, {
            ...options,
            headers: {
                'Content-Type': 'application/json',
                ...(clientId ? { 'X-Client-Id': clientId } : {}),
                ...(options.headers || {}),
            },
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) {
            const error = new Error(payload.error || `HTTP ${response.status}`);
            error.status = response.status;
            error.details = payload.details;
            throw error;
        }
        return payload;
    }

    function showMessage(message, type = '') {
        window.AppToasts?.show?.({
            variant: type || 'info',
            message,
        });
    }

    async function confirmCreateDefaultPallet() {
        if (window.AppToasts?.confirm) {
            return window.AppToasts.confirm(
                'Nie ma żadnej palety magazynowej. Żeby oznaczyć pozycję jako zebraną, system musi utworzyć paletę M01 i przypisać do niej tę pozycję.',
                {
                    title: 'Utworzyć paletę M01?',
                    confirmText: 'Tak, utwórz M01',
                    cancelText: 'Anuluj',
                },
            );
        }
        return window.confirm('Nie ma palety magazynowej. Utworzyć M01 i zebrać pozycję?');
    }

    async function confirmCreateDefaultPackage() {
        if (window.AppToasts?.confirm) {
            return window.AppToasts.confirm(
                'Nie ma żadnej paczki. Żeby oznaczyć pozycję jako zebraną, system musi utworzyć paczkę P01 i przypisać do niej tę pozycję.',
                {
                    title: 'Utworzyć paczkę P01?',
                    confirmText: 'Tak, utwórz P01',
                    cancelText: 'Anuluj',
                },
            );
        }
        return window.confirm('Nie ma paczki. Utworzyć P01 i zebrać pozycję?');
    }

    function socketItemName(item) {
        return (
            item?.model ||
            item?.Model ||
            item?.sku ||
            item?.SKU ||
            `pozycja ${item?.id || ''}`.trim()
        );
    }

    function socketItemsSummary(items) {
        const list = Array.isArray(items) ? items : [];
        if (!list.length) return 'pozycję';
        if (list.length === 1) {
            const item = list[0];
            const quantity = Number(item.quantity || 0);
            return `${socketItemName(item)}${quantity > 0 ? `, ${quantity} szt.` : ''}`;
        }
        return `${list.length} pozycje`;
    }

    function socketToastKey(data) {
        if (data?.type !== 'warehouse_order_items_updated') return null;
        const itemIds = Array.isArray(data.items)
            ? data.items
                  .map((item) => item.id)
                  .filter(Boolean)
                  .join(',')
            : '';
        return `${data.type}:${data.warehouseOrderId || ''}:${data.serverTimestamp || ''}:${itemIds}`;
    }

    function shouldSkipSocketToast(data) {
        const key = socketToastKey(data);
        if (!key) return false;
        if (recentSocketToastKeys.has(key)) return true;
        recentSocketToastKeys.set(key, Date.now());
        window.setTimeout(() => recentSocketToastKeys.delete(key), 5000);
        return false;
    }

    function showWarehouseSocketToast(data) {
        if (!window.AppToasts?.show) return;
        if (isOwnSocketEvent(data)) return;
        if (shouldSkipSocketToast(data)) return;

        if (data?.type === 'warehouse_order_items_updated') {
            const items = Array.isArray(data.items) ? data.items : [];
            const allCollected =
                items.length > 0 && items.every((item) => item.status === COLLECTED_STATUS);
            const anyCollected = items.some((item) => item.status === COLLECTED_STATUS);
            const orderNumber =
                data.orderNumber ||
                data.order?.orderNumber ||
                state.order?.orderNumber ||
                data.warehouseOrderId ||
                '-';

            window.AppToasts.show({
                variant: anyCollected ? 'success' : 'info',
                title: allCollected ? 'Zebrano produkt' : 'Zaktualizowano zbieranie',
                message: `${allCollected ? 'Zebrano' : 'Zmieniono status'} ${socketItemsSummary(items)} w zamówieniu ${orderNumber}.`,
            });
            return;
        }

        if (data?.type === 'warehouse_order_item_completed') {
            const itemName =
                data.item?.Model ||
                data.item?.model ||
                data.item?.SKU ||
                data.item?.sku ||
                'pozycję';
            const orderNumber =
                data.warehouseOrderNumber ||
                state.order?.orderNumber ||
                data.warehouseOrderId ||
                '-';
            const department = data.department || '-';
            window.AppToasts.show({
                variant: 'success',
                title: 'Ukończono pozycję',
                message: `Ukończono pozycję ${itemName} w zamówieniu magazynowym ${orderNumber} dla działu ${department}`,
            });
            return;
        }

        if (data?.type === 'warehouse_order_item_production_reopened') {
            const itemName =
                data.item?.Model ||
                data.item?.model ||
                data.item?.SKU ||
                data.item?.sku ||
                'pozycje';
            const orderNumber =
                data.warehouseOrderNumber ||
                state.order?.orderNumber ||
                data.warehouseOrderId ||
                '-';
            const department = data.department || '-';
            window.AppToasts.show({
                variant: 'warning',
                title: 'Cofnieto gotowosc pozycji',
                message: `Pozycja ${itemName} w zamowieniu magazynowym ${orderNumber} wrocila do produkcji dla dzialu ${department}.`,
            });
            return;
        }

        if (data?.type === 'warehouse_order_item_added_from_department') {
            const itemName =
                data.item?.Model ||
                data.item?.model ||
                data.item?.SKU ||
                data.item?.sku ||
                'pozycje';
            const orderNumber =
                data.warehouseOrderNumber ||
                state.order?.orderNumber ||
                data.warehouseOrderId ||
                '-';
            const department = data.department || '-';
            window.AppToasts.show({
                variant: 'info',
                title: 'Dodano pozycje z dzialu',
                message: `Dodano ${itemName} do zamowienia magazynowego ${orderNumber} dla dzialu ${department}.`,
            });
            return;
        }

        if (data?.type === 'department_order_ready') {
            const orderName = data.order?.name || data.orderId || 'zamówienie działowe';
            window.AppToasts.show({
                variant: 'success',
                title: 'Dział zgłosił gotowość',
                message: `Zamówienie ${orderName} zostało ukończone dla działu ${data.department || '-'}`,
            });
            return;
        }

        if (data?.type === 'department_pallet_created') {
            const department = eventDepartmentName(data);
            window.AppToasts.show({
                variant: 'info',
                title: 'Utworzono paletę',
                message: `${data.palletName || 'Paleta'} została dodana w dziale ${department} do zamówienia ${data.orderName || data.orderId || '-'}.`,
            });
            return;
        }

        if (
            data?.type === 'department_pallet_status_changed' ||
            data?.type === 'department_pallet_ready_changed'
        ) {
            const ready = Boolean(data.ready);
            const department = eventDepartmentName(data);
            const statusLabelText =
                data.statusLabel || (ready ? 'Czeka na odbiór kierowcy' : 'W trakcie');
            window.AppToasts.show({
                variant: ready ? 'success' : 'info',
                title: 'Zmieniono status palety',
                message: `${data.palletName || 'Paleta'} z działu ${department} ma status: ${statusLabelText}.`,
            });
            return;
        }

        if (data?.type === 'department_pallet_type_changed') {
            const department = eventDepartmentName(data);
            window.AppToasts.show({
                variant: 'info',
                title: 'Zmieniono konstrukcję palety',
                message: `${data.palletName || 'Paleta'} z działu ${department} ma teraz typ ${data.palletType || '-'}.`,
            });
            return;
        }

        if (data?.type === 'department_pallet_data_changed') {
            const department = eventDepartmentName(data);
            window.AppToasts.show({
                variant: 'info',
                title: 'Zmieniono dane palety',
                message: `${data.palletName || 'Paleta'} z działu ${department} została zaktualizowana.`,
            });
            return;
        }

        if (data?.type === 'department_pallet_deleted') {
            const department = eventDepartmentName(data);
            window.AppToasts.show({
                variant: 'info',
                title: 'Usunięto paletę',
                message: `${data.palletName || 'Paleta'} została usunięta z działu ${department}.`,
            });
            return;
        }

        if (data?.type === 'warehouse_pallet_created') {
            window.AppToasts.show({
                variant: 'info',
                title: 'Utworzono paletę magazynową',
                message: `${data.palletName || 'Paleta'} została dodana do tego zamówienia.`,
            });
            return;
        }

        if (data?.type === 'warehouse_pallet_deleted') {
            window.AppToasts.show({
                variant: 'info',
                title: 'Usunięto paletę magazynową',
                message: 'Paleta została usunięta z tego zamówienia.',
            });
            return;
        }

        if (
            data?.type === 'warehouse_pallet_status_changed' ||
            data?.type === 'warehouse_pallet_ready_changed'
        ) {
            const ready = Boolean(data.ready);
            const statusLabelText =
                data.statusLabel || (ready ? 'Czeka na odbiór kierowcy' : 'W trakcie');
            window.AppToasts.show({
                variant: ready ? 'success' : 'info',
                title: 'Zmieniono status palety magazynowej',
                message: `${data.palletName || 'Paleta'} ma status: ${statusLabelText}.`,
            });
            return;
        }

        if (data?.type === 'warehouse_pallet_type_changed') {
            window.AppToasts.show({
                variant: 'info',
                title: 'Zmieniono konstrukcję palety',
                message: `${data.palletName || 'Paleta'} ma teraz typ ${data.palletType || '-'}.`,
            });
            return;
        }

        if (data?.type === 'warehouse_pallet_data_changed') {
            window.AppToasts.show({
                variant: 'info',
                title: 'Zmieniono dane palety',
                message: `${data.palletName || 'Paleta'} została zaktualizowana.`,
            });
            return;
        }

        if (data?.type === 'warehouse_pallet_assigned') {
            window.AppToasts.show({
                variant: 'info',
                title: 'Przypisano paletę do działu',
                message: `${data.palletName || 'Paleta'} została przypisana do ${data.departmentName || data.department || 'działu'}.`,
            });
            return;
        }

        if (data?.type === 'warehouse_pallet_assignment_removed') {
            window.AppToasts.show({
                variant: 'info',
                title: 'Usunięto przypisanie palety',
                message: `${data.palletName || 'Paleta'} została odpięta od ${data.departmentName || data.department || 'działu'}.`,
            });
            return;
        }

        if (
            data?.type === 'warehouse_pallet_item_added' ||
            data?.type === 'warehouse_pallet_item_removed'
        ) {
            window.AppToasts.show({
                variant: 'info',
                title:
                    data.type === 'warehouse_pallet_item_added'
                        ? 'Dodano pozycję do palety'
                        : 'Wyjęto pozycję z palety',
                message: `${data.palletName || 'Paleta'} została zaktualizowana.`,
            });
            return;
        }

        if (data?.type === 'order_data_changed' && data.field === 'Paleta') {
            window.AppToasts.show({
                variant: 'info',
                title: 'Zmieniono paletę pozycji',
                message: `Pozycja z zamówienia ${data.tab || '-'} została przepięta na paletę ${data.value || '[brak]'}.`,
            });
            return;
        }

        if (data?.type === 'warehouse_order_status_changed') {
            window.AppToasts.show({
                variant: data.status === 'SHIPPED' ? 'success' : 'info',
                title: data.title || 'Status zamówienia magazynowego zmieniony',
                message: data.message || '',
            });
        }
    }

    function renderLoading() {
        elements.detailRoot.innerHTML = '<div class="loading-state">Ładowanie...</div>';
    }

    function renderEmpty(message) {
        elements.detailRoot.innerHTML = `<div class="panel"><div class="empty-state">${escapeHtml(message)}</div></div>`;
    }

    function renderStat(iconName, value, label) {
        return `
            <div class="stat">
                <div class="stat-icon">${icon(iconName)}</div>
                <div>
                    <div class="stat-value">${escapeHtml(value)}</div>
                    <div class="stat-label">${escapeHtml(label)}</div>
                </div>
            </div>
        `;
    }

    function renderDeadlineCard(order) {
        const stateMeta = deadlineState(order.dateTo);
        return `
            <div class="deadline-card ${stateMeta.tone}">
                <div class="deadline-icon">${icon('timer')}</div>
                <div>
                    <div class="deadline-label">Termin realizacji</div>
                    <div class="deadline-date">${escapeHtml(formatDate(order.dateTo))}</div>
                    <div class="deadline-state">${escapeHtml(stateMeta.label)}</div>
                </div>
            </div>
        `;
    }

    function renderStatusSelect() {
        return `
            <select class="select" id="orderStatusSelect" aria-label="Status zamówienia">
                ${state.orderStatuses
                    .map(
                        (status) => `
                    <option value="${escapeHtml(status.code)}" ${status.code === state.order.status ? 'selected' : ''}>
                        ${escapeHtml(status.label || status.name)}
                    </option>
                `,
                    )
                    .join('')}
            </select>
        `;
    }

    function metaBadge(label, value) {
        return `
            <div class="meta-badge">
                ${escapeHtml(label)}
                <span>${escapeHtml(value || '-')}</span>
            </div>
        `;
    }

    function renderArchiveButton(order) {
        const archived = Boolean(order.archivedAt);
        if (state.archiveMode || archived) {
            return `
                <button class="btn btn-primary" id="restoreOrderBtn" type="button" ${archived ? '' : 'disabled'}>
                    ${icon('rotate-ccw')}
                    Przywróć z archiwum
                </button>
            `;
        }
        return `
            <button class="btn btn-danger" id="archiveOrderBtn" type="button" ${archived ? 'disabled' : ''}>
                ${icon('archive')}
                Archiwizuj
            </button>
        `;
    }

    function publicOrderUrl(order) {
        if (!order?.publicShareToken) return '';
        const url = new URL('/podglad-zamowienia.html', window.location.origin);
        url.searchParams.set('token', order.publicShareToken);
        return url.toString();
    }

    async function copyPublicOrderLink() {
        const url = publicOrderUrl(state.order);
        if (!url) {
            showMessage('Brak tokenu publicznego podglądu dla tego zamówienia.', 'error');
            return;
        }

        try {
            if (navigator.clipboard?.writeText) {
                await navigator.clipboard.writeText(url);
            } else {
                const textarea = document.createElement('textarea');
                textarea.value = url;
                textarea.setAttribute('readonly', '');
                textarea.style.position = 'fixed';
                textarea.style.left = '-9999px';
                document.body.appendChild(textarea);
                textarea.select();
                document.execCommand('copy');
                textarea.remove();
            }
            showMessage('Skopiowano link podglądu dla kontrahenta.', 'success');
        } catch (error) {
            showMessage('Nie udało się skopiować linku podglądu.', 'error');
        }
    }

    function uniqueOptions(items, getter) {
        const options = new Map();
        items.forEach((item) => {
            const value = getter(item);
            if (!value?.key) return;
            if (!options.has(value.key)) options.set(value.key, value.label || value.key);
        });
        return [...options.entries()];
    }

    function getVisibleItems() {
        const filters = state.itemFilters;
        const search = filters.search.trim().toLowerCase();
        const items = (state.order.items || []).filter((item) => {
            const itemDepartment = item.department || '';
            const text = [
                item.sku,
                item.model,
                item.departmentName,
                item.department,
                item.palletName,
                item.packageName,
            ]
                .join(' ')
                .toLowerCase();
            if (search && !text.includes(search)) return false;
            if (filters.department && itemDepartment !== filters.department) return false;
            if (filters.status && item.status !== filters.status) return false;
            return true;
        });

        return items.sort((left, right) => {
            if (filters.sort === 'sku')
                return String(left.sku || '').localeCompare(String(right.sku || ''), 'pl');
            if (filters.sort === 'department') {
                return String(left.departmentName || left.department || '').localeCompare(
                    String(right.departmentName || right.department || ''),
                    'pl',
                );
            }
            if (filters.sort === 'quantity_desc')
                return (right.quantity || 0) - (left.quantity || 0);
            if (filters.sort === 'status')
                return String(left.status || '').localeCompare(String(right.status || ''), 'pl');
            return (left.sortOrder ?? left.id ?? 0) - (right.sortOrder ?? right.id ?? 0);
        });
    }

    function renderItemsControls(visibleCount, totalCount) {
        const items = state.order.items || [];
        const departments = uniqueOptions(items, (item) => ({
            key: item.department,
            label: item.departmentName || item.department,
        }));

        return `
            <div class="items-controls">
                <div class="items-search">
                    ${icon('search')}
                    <input id="itemsSearchInput" type="search" value="${escapeHtml(state.itemFilters.search)}" placeholder="Szukaj SKU, modelu lub działu">
                </div>
                <select class="select compact-select" id="itemsDepartmentFilter" aria-label="Filtr działu">
                    <option value="">Wszystkie działy</option>
                    ${departments
                        .map(
                            ([value, label]) => `
                        <option value="${escapeHtml(value)}" ${state.itemFilters.department === value ? 'selected' : ''}>
                            ${escapeHtml(label)}
                        </option>
                    `,
                        )
                        .join('')}
                </select>
                <select class="select compact-select" id="itemsStatusFilter" aria-label="Filtr statusu pozycji">
                    <option value="">Wszystkie statusy</option>
                    ${state.itemStatuses
                        .map(
                            (status) => `
                        <option value="${escapeHtml(status.code)}" ${state.itemFilters.status === status.code ? 'selected' : ''}>
                            ${escapeHtml(status.label || status.name)}
                        </option>
                    `,
                        )
                        .join('')}
                </select>
                <select class="select compact-select" id="itemsSortSelect" aria-label="Sortowanie pozycji">
                    <option value="sortOrder" ${state.itemFilters.sort === 'sortOrder' ? 'selected' : ''}>Kolejność importu</option>
                    <option value="sku" ${state.itemFilters.sort === 'sku' ? 'selected' : ''}>SKU A-Z</option>
                    <option value="department" ${state.itemFilters.sort === 'department' ? 'selected' : ''}>Dział A-Z</option>
                    <option value="quantity_desc" ${state.itemFilters.sort === 'quantity_desc' ? 'selected' : ''}>Ilość malejąco</option>
                    <option value="status" ${state.itemFilters.sort === 'status' ? 'selected' : ''}>Status A-Z</option>
                </select>
                <div class="items-count">${escapeHtml(visibleCount)}/${escapeHtml(totalCount)} pozycji</div>
            </div>
        `;
    }

    function itemProductKey(item) {
        return item.productId
            ? `product:${item.productId}`
            : `sku:${item.sku || ''}:${item.model || ''}`;
    }

    function splitItemSummary(item) {
        const items = state.order?.items || [];
        const key = itemProductKey(item);
        const group = items.filter((entry) => itemProductKey(entry) === key);
        if (group.length < 2) return '';

        return 'Produkt częściowo zrealizowany';
    }

    function renderItemsTable() {
        const visibleItems = getVisibleItems();
        const totalItems = (state.order.items || []).length;
        const readOnly = isOrderReadOnly();
        const showQuickStatusButtons = canEditWarehouseItemStatuses() && !readOnly;
        const useActionMenu = !showQuickStatusButtons && !readOnly;
        const rows = visibleItems
            .map((item) => {
                const splitSummary = splitItemSummary(item);
                return `
            <tr>
                <td>
                    <div class="sku">${escapeHtml(item.sku || '-')}</div>
                    <div class="muted">${escapeHtml(item.model || '-')}</div>
                    ${splitSummary ? `<div class="split-item-note">${escapeHtml(splitSummary)}</div>` : ''}
                </td>
                <td>${escapeHtml(item.departmentName || item.department || '-')}</td>
                <td>${escapeHtml(item.quantity || 0)}</td>
                <td>${escapeHtml(isSmallOrder() ? item.packageName || '-' : item.palletName || '-')}</td>
                <td>
                    ${statusPill(item.status, state.itemStatuses)}
                    ${item.errorReason ? `<div class="item-error-reason">${escapeHtml(item.errorReason)}</div>` : ''}
                </td>
                <td class="actions-cell">
                    ${
                        useActionMenu
                            ? `
                        <button
                            class="item-menu-button"
                            type="button"
                            title="Akcje pozycji"
                            data-item-menu="${escapeHtml(item.id)}"
                            ${readOnly ? 'disabled' : ''}
                        >
                            ${icon('ellipsis')}
                        </button>
                    `
                            : showQuickStatusButtons
                              ? `
                        <div class="row-actions" aria-label="Zmień status pozycji">
                            <button
                                class="item-action item-action-collected"
                                type="button"
                                data-item-status="${escapeHtml(item.id)}"
                                data-status="${COLLECTED_STATUS}"
                                ${readOnly || item.status === COLLECTED_STATUS ? 'disabled' : ''}
                            >
                                ${icon('package-check')} Zebrane
                            </button>
                            <button
                                class="item-action"
                                type="button"
                                data-partial-item="${escapeHtml(item.id)}"
                                ${readOnly || item.status !== NOT_COLLECTED_STATUS || (Number(item.quantity) || 0) <= 1 ? 'disabled' : ''}
                            >
                                ${icon('split')} Częściowo
                            </button>
                            <button
                                class="item-action item-action-missing"
                                type="button"
                                data-item-status="${escapeHtml(item.id)}"
                                data-status="${NOT_COLLECTED_STATUS}"
                                ${readOnly || item.status === NOT_COLLECTED_STATUS ? 'disabled' : ''}
                            >
                                ${icon('package-x')} Niezebrane
                            </button>
                        </div>
                    `
                              : '<span class="muted">-</span>'
                    }
                </td>
            </tr>
        `;
            })
            .join('');

        return `
            ${renderItemsControls(visibleItems.length, totalItems)}
            <div class="items-table-wrap">
                <table>
                    <thead>
                        <tr>
                            <th>Produkt</th>
                            <th>Dział</th>
                            <th>Ilość</th>
                            <th>${isSmallOrder() ? 'Paczka' : 'Paleta'}</th>
                            <th>Status</th>
                            <th>Akcje</th>
                        </tr>
                    </thead>
                    <tbody>${rows || '<tr><td colspan="6" class="muted">Brak pozycji dla wybranych filtrów</td></tr>'}</tbody>
                </table>
            </div>
        `;
    }

    function renderDepartmentProgress() {
        const departments = Array.isArray(state.order.departmentProgress)
            ? state.order.departmentProgress
            : [];
        if (!departments.length) {
            return '<div class="empty-state">Brak zamówień działowych.</div>';
        }

        return `
            <div class="items-table-wrap">
                <table>
                    <thead>
                        <tr>
                            <th>Dział</th>
                            <th>Zamówienie</th>
                            <th>Gotowe</th>
                            <th>Status</th>
                            <th>Pozycje</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${departments
                            .map(
                                (department) => `
                            <tr>
                                <td>${escapeHtml(department.departmentName || department.department || '-')}</td>
                                <td>${escapeHtml(department.orderNumber || '-')}</td>
                                <td>
                                    <div class="department-progress-value">
                                        ${escapeHtml(department.completedQuantity || 0)}/${escapeHtml(department.totalQuantity || 0)}
                                    </div>
                                    <div class="department-progress-bar">
                                        <div style="width:${progressPercent(department.completedQuantity || 0, department.totalQuantity || 0)}%"></div>
                                    </div>
                                </td>
                                <td>${departmentReadyBadge(department)}</td>
                                <td>${escapeHtml(department.itemCount || 0)}</td>
                            </tr>
                        `,
                            )
                            .join('')}
                    </tbody>
                </table>
            </div>
        `;
    }

    function renderTabs() {
        const tabs = [
            { id: 'items', label: 'Pozycje', icon: 'package' },
            ...(isSmallOrder()
                ? []
                : [{ id: 'departments', label: 'Postęp działów', icon: 'list-checks' }]),
        ];
        return `
            <nav class="detail-tabs" aria-label="Zakładki szczegółów zamówienia">
                ${tabs
                    .map(
                        (tab) => `
                    <button class="detail-tab ${state.activeTab === tab.id ? 'active' : ''}" type="button" data-detail-tab="${tab.id}">
                        ${icon(tab.icon)}
                        ${escapeHtml(tab.label)}
                    </button>
                `,
                    )
                    .join('')}
            </nav>
        `;
    }
    function renderActiveTab(readOnly) {
        if (state.activeTab === 'departments' && isSmallOrder()) state.activeTab = 'items';
        if (state.activeTab === 'departments') return renderDepartmentProgress();
        return renderItemsTable();
    }

    function renderDetail() {
        const order = state.order;
        if (!order) {
            renderEmpty('Nie znaleziono zamówienia.');
            return;
        }

        const counts = order.counts || {};
        const pallets = isSmallOrder() ? order.packageProgress || {} : order.palletProgress || {};
        const readOnly = isOrderReadOnly();
        const readyQuantity = counts.readyQuantity ?? counts.collectedQuantity ?? 0;
        elements.pageTitle.textContent = order.orderNumber || 'Zamówienie magazynowe';
        elements.pageSubtitle.textContent = order.company || 'Magazyn';

        elements.detailRoot.innerHTML = `
            <section class="panel">
                <div class="panel-header">
                    <div>
                        <div class="meta-badges">
                            ${metaBadge('Utworzone', formatDateTime(order.createdAt))}
                            ${metaBadge('Rozdzielone', formatDateTime(order.distributedAt))}
                            ${metaBadge('Pakowanie rozpoczęte', formatDateTime(order.packingStartedAt))}
                            ${metaBadge('Gotowe', formatDateTime(order.readyAt))}
                            ${metaBadge('Wysłane', formatDateTime(order.archivedAt))}
                        </div>
                    </div>
                    <div class="detail-actions">
                        ${
                            order.publicShareToken
                                ? `
                            <button class="btn" id="copyPublicOrderLinkBtn" type="button">
                                ${icon('link')} Link dla kontrahenta
                            </button>
                        `
                                : ''
                        }
                        <a class="btn" href="${
                            isSmallOrder()
                                ? `/dzialy/magazyn/warehouse-packages.html?id=${encodeURIComponent(order.id)}`
                                : `/dzialy/magazyn/warehouse-pallets.html?id=${encodeURIComponent(order.id)}`
                        }">
                            ${isSmallOrder() ? icon('package') : icon('boxes')} ${isSmallOrder() ? 'Paczki' : 'Palety'}
                        </a>
                        ${renderArchiveButton(order)}
                    </div>
                </div>
                <div class="panel-body">
                    ${
                        order.noPallets
                            ? `
                        <div class="no-pallet-mode-banner">
                            <div class="no-pallet-mode-banner-icon">${icon('triangle-alert')}</div>
                            <div>
                                <strong>Zamówienie zbierane bez palet</strong>
                                <span>Wszystkie pozycje będą przypisane do M01, ale waga M01 i każdej kolejnej palety jest wpisywana ręcznie.</span>
                            </div>
                        </div>
                    `
                            : ''
                    }
                    <div class="status-toolbar">
                        <div>
                            <p class="status-toolbar-title">Aktualny status</p>
                            <div class="status-toolbar-current">${statusPill(order.status, state.orderStatuses)}</div>
                        </div>
                        <div class="detail-actions">
                            ${renderStatusSelect()}
                            <button class="btn btn-primary" id="saveStatusBtn" type="button" ${readOnly ? 'disabled' : ''}>
                                ${icon('save')} Zapisz status
                            </button>
                        </div>
                    </div>
                    ${renderDeadlineCard(order)}
                    <div class="stats-grid">
                        ${renderStat('package', `${readyQuantity}/${counts.totalQuantity || 0}`, 'Produkty gotowe')}
                        ${renderStat('list-checks', counts.notCollectedQuantity || 0, 'Do działów')}
                        ${renderStat(isSmallOrder() ? 'package' : 'boxes', `${pallets.ready || 0}/${pallets.total || 0}`, isSmallOrder() ? 'Paczki gotowe' : 'Palety gotowe')}
                        ${renderStat('layers', counts.itemCount || 0, 'Pozycje')}
                    </div>
                </div>
            </section>

            <section class="panel">
                <div class="panel-header">
                    <div>
                        <h2 class="panel-title">Szczegóły zamówienia</h2>
                        <p class="panel-meta">Pozycje magazynu oraz postęp działów.</p>
                    </div>
                </div>
                <div class="panel-body">
                    ${renderTabs()}
                    ${renderActiveTab(readOnly)}
                </div>
            </section>
        `;

        const statusSelect = getElement('orderStatusSelect');
        if (statusSelect) statusSelect.disabled = readOnly;

        getElement('saveStatusBtn')?.addEventListener('click', saveSelectedStatus);
        getElement('copyPublicOrderLinkBtn')?.addEventListener('click', copyPublicOrderLink);
        getElement('archiveOrderBtn')?.addEventListener('click', openArchiveModal);
        getElement('restoreOrderBtn')?.addEventListener('click', restoreOrder);
        bindTabs();
        if (state.activeTab === 'items') bindItemsControls();
        elements.detailRoot.querySelectorAll('[data-item-status]').forEach((button) => {
            button.addEventListener('click', () =>
                updateItemStatus(button.dataset.itemStatus, button.dataset.status),
            );
        });
        elements.detailRoot.querySelectorAll('[data-partial-item]').forEach((button) => {
            button.addEventListener('click', () =>
                openPartialCollectionModal(button.dataset.partialItem),
            );
        });
        elements.detailRoot.querySelectorAll('[data-item-menu]').forEach((button) => {
            button.addEventListener('click', () => openItemActionsModal(button.dataset.itemMenu));
        });
        refreshIcons();
    }

    function bindTabs() {
        elements.detailRoot.querySelectorAll('[data-detail-tab]').forEach((button) => {
            button.addEventListener('click', () => {
                state.activeTab = button.dataset.detailTab || 'items';
                renderDetail();
            });
        });
    }
    function bindItemsControls() {
        const searchInput = getElement('itemsSearchInput');
        const departmentFilter = getElement('itemsDepartmentFilter');
        const statusFilter = getElement('itemsStatusFilter');
        const sortSelect = getElement('itemsSortSelect');

        searchInput?.addEventListener('change', () => {
            state.itemFilters.search = searchInput.value;
            renderDetail();
        });
        departmentFilter?.addEventListener('change', () => {
            state.itemFilters.department = departmentFilter.value;
            renderDetail();
        });
        statusFilter?.addEventListener('change', () => {
            state.itemFilters.status = statusFilter.value;
            renderDetail();
        });
        sortSelect?.addEventListener('change', () => {
            state.itemFilters.sort = sortSelect.value;
            renderDetail();
        });
    }

    async function loadStatuses() {
        const [orderStatuses, itemStatuses] = await Promise.all([
            fetchJson('/api/warehouse-orders/statuses'),
            fetchJson('/api/warehouse-orders/item-statuses'),
        ]);
        state.orderStatuses = Array.isArray(orderStatuses) ? orderStatuses : [];
        state.itemStatuses = Array.isArray(itemStatuses) ? itemStatuses : [];
    }

    async function loadOrder({ showLoading = true, preserveScroll = false } = {}) {
        if (!state.orderId) {
            renderEmpty('Brak identyfikatora zamówienia.');
            return;
        }

        const scrollY = window.scrollY;
        state.loading = true;
        if (showLoading) renderLoading();
        try {
            state.order = await fetchJson(
                `/api/warehouse-orders/${encodeURIComponent(state.orderId)}`,
            );
            renderDetail();
            if (preserveScroll) requestAnimationFrame(() => window.scrollTo(0, scrollY));
        } catch (error) {
            renderEmpty(error.message);
        } finally {
            state.loading = false;
        }
    }

    async function patchOrderStatus(status) {
        return fetchJson(`/api/warehouse-orders/${encodeURIComponent(state.orderId)}/status`, {
            method: 'PATCH',
            body: JSON.stringify({ status }),
        });
    }

    function defaultNoPalletRows() {
        const pallets = Array.isArray(state.order?.pallets) ? state.order.pallets : [];
        const manualPallets = pallets.filter((pallet) => !pallet.ownerDepartmentId);
        const rows = manualPallets.length ? manualPallets : [{ name: 'M01', manualWeightKg: '' }];
        return rows.map((pallet, index) => ({
            name: `M${String(index + 1).padStart(2, '0')}`,
            weight: pallet.manualWeightKg ?? pallet.summary?.manualWeightKg ?? '',
        }));
    }

    function noPalletRowsHtml(rows) {
        return rows
            .map(
                (row, index) => `
            <label class="no-pallet-weight-row">
                <span class="no-pallet-weight-name">${escapeHtml(row.name || `M${String(index + 1).padStart(2, '0')}`)}</span>
                <input class="input" name="weight" type="number" min="0" step="0.01" value="${escapeHtml(row.weight)}" required>
            </label>
        `,
            )
            .join('');
    }

    function openNoPalletsTransportModal() {
        return new Promise((resolve) => {
            let rows = defaultNoPalletRows();
            const backdrop = document.createElement('div');
            backdrop.className = 'modal-backdrop open';
            backdrop.setAttribute('aria-hidden', 'false');

            function renderRows() {
                const container = backdrop.querySelector('[data-no-pallets-rows]');
                if (container) container.innerHTML = noPalletRowsHtml(rows);
            }

            backdrop.innerHTML = `
                <div class="modal" role="dialog" aria-modal="true" aria-labelledby="noPalletsTransportTitle">
                    <div class="modal-header">
                        <h2 class="modal-title" id="noPalletsTransportTitle">Tryb bez palet</h2>
                    </div>
                    <form data-no-pallets-form>
                        <div class="modal-body">
                            <p>To zamówienie było zbierane bez realnych palet. Podaj ręczne wagi palet; system usunie obecne palety, utworzy M01, M02... i przypisze wszystkie pozycje do M01. Waga M01 też zostanie ustawiona ręcznie z tego formularza.</p>
                            <div class="no-pallet-weights-grid" data-no-pallets-rows></div>
                            <button class="btn no-pallet-add-row" type="button" data-add-no-pallet-row>${icon('plus')} Dodaj paletę</button>
                        </div>
                        <div class="modal-actions">
                            <button class="btn" type="button" data-cancel-no-pallets>Anuluj</button>
                            <button class="btn btn-primary" type="submit">${icon('truck')} Ustaw transport</button>
                        </div>
                    </form>
                </div>
            `;
            document.body.appendChild(backdrop);
            renderRows();
            refreshIcons();

            function close(value) {
                backdrop.remove();
                resolve(value);
            }

            backdrop.addEventListener('click', (event) => {
                if (event.target === backdrop || event.target.closest('[data-cancel-no-pallets]'))
                    close(null);
                if (event.target.closest('[data-add-no-pallet-row]')) {
                    rows = [...backdrop.querySelectorAll('input[name="weight"]')].map(
                        (input, index) => ({
                            name: `M${String(index + 1).padStart(2, '0')}`,
                            weight: input.value,
                        }),
                    );
                    rows = [
                        ...rows,
                        { name: `M${String(rows.length + 1).padStart(2, '0')}`, weight: '' },
                    ];
                    renderRows();
                }
            });
            backdrop
                .querySelector('[data-no-pallets-form]')
                ?.addEventListener('submit', (event) => {
                    event.preventDefault();
                    const weights = [...backdrop.querySelectorAll('input[name="weight"]')].map(
                        (input) => Number(input.value),
                    );
                    if (weights.some((weight) => !Number.isFinite(weight) || weight < 0)) {
                        showMessage('Podaj poprawne wagi palet.', 'error');
                        return;
                    }
                    close(weights.map((weight) => ({ weightKg: weight })));
                });
            backdrop.querySelector('input[name="weight"]')?.focus();
        });
    }

    async function finalizeNoPalletsForTransport(pallets) {
        return fetchJson(
            `/api/warehouse-orders/${encodeURIComponent(state.orderId)}/no-pallets/transport-pallets`,
            {
                method: 'POST',
                body: JSON.stringify({ pallets }),
            },
        );
    }

    function shouldPromptReadyForCollection() {
        const params = new URLSearchParams(window.location.search);
        return params.get('promptReadyForCollection') === '1';
    }

    function clearReadyForCollectionPromptParam() {
        const url = new URL(window.location.href);
        url.searchParams.delete('promptReadyForCollection');
        window.history.replaceState({}, '', url.toString());
    }

    function closeReadyForCollectionModal(backdrop) {
        clearReadyForCollectionPromptParam();
        backdrop?.remove();
    }

    async function confirmReadyForCollection(backdrop) {
        const confirmButton = backdrop.querySelector('[data-confirm-ready-for-collection]');
        const cancelButton = backdrop.querySelector('[data-cancel-ready-for-collection]');
        confirmButton.disabled = true;
        cancelButton.disabled = true;

        try {
            await patchOrderStatus(READY_FOR_COLLECTION_STATUS);
            closeReadyForCollectionModal(backdrop);
            await loadOrder({ showLoading: false, preserveScroll: true });
            showMessage('Zamówienie przeniesione w status: Do zbierania.', 'success');
        } catch (error) {
            confirmButton.disabled = false;
            cancelButton.disabled = false;
            showMessage(error.message, 'error');
        }
    }

    function openReadyForCollectionModal() {
        if (!shouldPromptReadyForCollection()) return;
        if (
            !state.order ||
            isOrderReadOnly() ||
            state.order.status === READY_FOR_COLLECTION_STATUS
        ) {
            clearReadyForCollectionPromptParam();
            return;
        }

        const backdrop = document.createElement('div');
        backdrop.className = 'modal-backdrop open';
        backdrop.setAttribute('aria-hidden', 'false');
        backdrop.innerHTML = `
            <div class="modal" role="dialog" aria-modal="true" aria-labelledby="readyForCollectionTitle">
                <div class="modal-header">
                    <h2 class="modal-title" id="readyForCollectionTitle">Czy chcesz od razu przenieść zamówienie w status: Do zbierania?</h2>
                </div>
                <div class="modal-body">
                    Możesz od razu ustawić status magazynowy na <strong>Do zbierania</strong> albo zostawić obecny status i zrobić to później.
                </div>
                <div class="modal-actions">
                    <button class="btn" type="button" data-cancel-ready-for-collection>Nie teraz</button>
                    <button class="btn btn-primary" type="button" data-confirm-ready-for-collection>
                        ${icon('list-checks')}
                        Przenieś
                    </button>
                </div>
            </div>
        `;

        backdrop.addEventListener('click', (event) => {
            if (
                event.target === backdrop ||
                event.target.closest('[data-cancel-ready-for-collection]')
            ) {
                closeReadyForCollectionModal(backdrop);
            }
        });
        backdrop
            .querySelector('[data-confirm-ready-for-collection]')
            ?.addEventListener('click', () => {
                confirmReadyForCollection(backdrop);
            });
        document.body.appendChild(backdrop);
        refreshIcons();
        backdrop.querySelector('[data-confirm-ready-for-collection]')?.focus();
    }

    async function archiveOrder() {
        if (!state.orderId) return;
        elements.confirmArchiveBtn.disabled = true;
        try {
            await fetchJson(`/api/warehouse-orders/${encodeURIComponent(state.orderId)}/archive`, {
                method: 'POST',
            });
            closeArchiveModal();
            await loadOrder({ showLoading: false, preserveScroll: true });
            showMessage('Zamówienie zarchiwizowane.', 'success');
        } catch (error) {
            showMessage(error.message, 'error');
        } finally {
            elements.confirmArchiveBtn.disabled = false;
        }
    }

    async function restoreOrder() {
        if (!state.orderId) return;
        try {
            await fetchJson(`/api/warehouse-orders/${encodeURIComponent(state.orderId)}/restore`, {
                method: 'POST',
            });
            state.archiveMode = false;
            const url = new URL(window.location.href);
            url.searchParams.delete('archived');
            window.history.replaceState({}, '', url.toString());
            await loadOrder({ showLoading: false, preserveScroll: true });
            showMessage('Zamówienie przywrócone z archiwum.', 'success');
        } catch (error) {
            showMessage(error.message, 'error');
        }
    }

    function openArchiveModal() {
        elements.archiveModal?.classList.add('open');
        elements.archiveModal?.setAttribute('aria-hidden', 'false');
        elements.confirmArchiveBtn?.focus();
    }

    function closeArchiveModal() {
        elements.archiveModal?.classList.remove('open');
        elements.archiveModal?.setAttribute('aria-hidden', 'true');
    }

    function openSmallOrderBackwardStatusModal() {
        elements.smallOrderBackwardStatusModal?.classList.add('open');
        elements.smallOrderBackwardStatusModal?.setAttribute('aria-hidden', 'false');
        elements.closeSmallOrderBackwardStatusModalBtn?.focus();
    }

    function closeSmallOrderBackwardStatusModal() {
        elements.smallOrderBackwardStatusModal?.classList.remove('open');
        elements.smallOrderBackwardStatusModal?.setAttribute('aria-hidden', 'true');
    }

    async function saveSelectedStatus() {
        if (isOrderReadOnly()) return;

        const select = getElement('orderStatusSelect');
        const status = select?.value;
        const previousStatus = state.order?.status;

        if (!status || status === previousStatus) return;

        if (isSmallOrder() && isStatusMovingBackward(previousStatus, status)) {
            if (select) {
                select.value = previousStatus || '';
            }

            openSmallOrderBackwardStatusModal();
            return;
        }

        try {
            const confirmed = await canSaveStatus(status);

            if (!confirmed) {
                if (select) select.value = previousStatus || '';
                return;
            }

            if (
                state.order?.noPallets &&
                previousStatus === PRODUCTION_SHORTAGES_STATUS &&
                status === WAITING_FOR_TRANSPORT_STATUS
            ) {
                const pallets = await openNoPalletsTransportModal();

                if (!pallets) {
                    if (select) select.value = previousStatus || '';
                    return;
                }

                await finalizeNoPalletsForTransport(pallets);
                await loadOrder({
                    showLoading: false,
                    preserveScroll: true,
                });

                showMessage(
                    'Palety no-pallets zapisane, status ustawiony na transport.',
                    'success',
                );
                return;
            }

            await patchOrderStatus(status);

            await loadOrder({
                showLoading: false,
                preserveScroll: true,
            });

            showMessage('Status zamówienia zapisany.', 'success');
        } catch (error) {
            if (select) {
                select.value = previousStatus || '';
            }

            if (
                error.status === 409 &&
                error.details?.code === 'SMALL_ORDER_STATUS_CANNOT_MOVE_BACKWARD'
            ) {
                openSmallOrderBackwardStatusModal();
                return;
            }

            showMessage(error.message, 'error');
        }
    }
    async function updateItemStatus(itemId, status, quantity = null) {
        if (isOrderReadOnly()) return;
        if (!canEditWarehouseItemStatuses()) return;
        if (!state.orderId) return;
        try {
            if (quantity === null && status === COLLECTED_STATUS) {
                const hasTarget = isSmallOrder()
                    ? Boolean((state.order?.packages || []).length)
                    : Boolean(warehousePalletOptions().length);
                const confirmed =
                    hasTarget ||
                    (isSmallOrder()
                        ? await confirmCreateDefaultPackage()
                        : await confirmCreateDefaultPallet());
                if (!confirmed) return;
            }
            await fetchJson(
                `/api/warehouse-orders/${encodeURIComponent(state.orderId)}/items/${encodeURIComponent(itemId)}/status`,
                {
                    method: 'PATCH',
                    body: JSON.stringify({
                        status,
                        ...(quantity !== null ? { quantity } : {}),
                    }),
                },
            );
            await loadOrder({ showLoading: false, preserveScroll: true });
            showMessage('Status pozycji zapisany.', 'success');
        } catch (error) {
            showMessage(error.message, 'error');
        }
    }

    async function openPartialCollectionModal(itemId) {
        const item = findOrderItem(itemId);
        const maxQuantity = Number(item?.quantity || 0);
        if (!item || isOrderReadOnly() || item.status !== NOT_COLLECTED_STATUS || maxQuantity <= 1)
            return;

        const backdrop = document.createElement('div');
        backdrop.className = 'modal-backdrop open';
        backdrop.setAttribute('aria-hidden', 'false');
        backdrop.innerHTML = `
            <div class="modal" role="dialog" aria-modal="true" aria-labelledby="partialCollectionTitle">
                <div class="modal-header">
                    <h2 class="modal-title" id="partialCollectionTitle">Zrealizuj częściowo</h2>
                </div>
                <div class="modal-body">
                    <div class="sku">${escapeHtml(itemLabel(item))}</div>
                    <p class="partial-hint">Do zebrania jest ${escapeHtml(maxQuantity)} szt. Podaj ile sztuk zostało zebranych.</p>
                    <label class="partial-field">
                        <span>Ilość zebrana</span>
                        <input id="partialCollectionQuantity" type="number" min="1" max="${escapeHtml(maxQuantity - 1)}" step="1" value="1">
                    </label>
                    <div class="partial-preview" id="partialCollectionPreview"></div>
                    <div class="partial-error" id="partialCollectionError"></div>
                </div>
                <div class="modal-actions">
                    <button class="btn" type="button" data-close-partial-collection>Anuluj</button>
                    <button class="btn btn-primary" type="button" data-confirm-partial-collection>${icon('split')} Zapisz podział</button>
                </div>
            </div>
        `;

        const input = backdrop.querySelector('#partialCollectionQuantity');
        const preview = backdrop.querySelector('#partialCollectionPreview');
        const errorNode = backdrop.querySelector('#partialCollectionError');
        const parsedQuantity = () =>
            Number.parseInt(String(input?.value || '').replace(',', '.'), 10);
        const updatePreview = () => {
            const quantity = parsedQuantity();
            const valid = Number.isFinite(quantity) && quantity > 0 && quantity < maxQuantity;
            errorNode.textContent = valid ? '' : `Podaj liczbę od 1 do ${maxQuantity - 1}.`;
            preview.textContent = valid
                ? `Dalej na produkcję trafi ${maxQuantity - quantity} szt.`
                : '';
            return valid;
        };

        const close = () => backdrop.remove();
        backdrop.addEventListener('click', async (event) => {
            if (
                event.target === backdrop ||
                event.target.closest('[data-close-partial-collection]')
            ) {
                close();
                return;
            }
            if (event.target.closest('[data-confirm-partial-collection]')) {
                if (!updatePreview()) return;
                const quantity = parsedQuantity();
                close();
                await updateItemStatus(item.id, COLLECTED_STATUS, quantity);
            }
        });
        input?.addEventListener('input', updatePreview);
        document.body.appendChild(backdrop);
        refreshIcons();
        updatePreview();
        input?.focus();
        input?.select();
    }

    function findOrderItem(itemId) {
        return (
            (state.order?.items || []).find((item) => String(item.id) === String(itemId)) || null
        );
    }

    function itemLabel(item) {
        return [item?.sku, item?.model].filter(Boolean).join(' - ') || 'pozycję';
    }

    function hasActiveDepartmentOrderForItem(item) {
        return (state.order?.departmentProgress || []).some(
            (department) => String(department.department || '') === String(item?.department || ''),
        );
    }

    function warehousePalletOptions() {
        return (state.order?.pallets || [])
            .filter((pallet) => !pallet.ownerDepartmentId)
            .map((pallet) => ({
                id: pallet.id,
                name: pallet.name,
                summary: pallet.summary || {},
            }));
    }

    async function chooseWarehousePallet() {
        const pallets = warehousePalletOptions();
        if (!pallets.length) {
            showMessage('Brak palety magazynowej dla tego zamówienia.', 'error');
            return null;
        }
        if (pallets.length === 1) return pallets[0];

        return new Promise((resolve) => {
            const backdrop = document.createElement('div');
            backdrop.className = 'modal-backdrop open';
            backdrop.setAttribute('aria-hidden', 'false');
            backdrop.innerHTML = `
                <div class="modal" role="dialog" aria-modal="true" aria-labelledby="choosePalletTitle">
                    <div class="modal-header">
                        <h2 class="modal-title" id="choosePalletTitle">Wybierz paletę magazynową</h2>
                    </div>
                    <div class="modal-body">
                        <select class="select" id="warehousePalletSelect" aria-label="Paleta magazynowa">
                            ${pallets
                                .map(
                                    (pallet) => `
                                <option value="${escapeHtml(pallet.id)}">
                                    ${escapeHtml(pallet.name)} (${escapeHtml(pallet.summary.quantity || 0)} szt.)
                                </option>
                            `,
                                )
                                .join('')}
                        </select>
                    </div>
                    <div class="modal-actions">
                        <button class="btn" type="button" data-cancel-pallet-choice>Anuluj</button>
                        <button class="btn btn-primary" type="button" data-confirm-pallet-choice>Wybierz</button>
                    </div>
                </div>
            `;
            const close = (value) => {
                backdrop.remove();
                resolve(value);
            };
            backdrop.addEventListener('click', (event) => {
                if (
                    event.target === backdrop ||
                    event.target.closest('[data-cancel-pallet-choice]')
                )
                    close(null);
                if (event.target.closest('[data-confirm-pallet-choice]')) {
                    const selectedId = backdrop.querySelector('#warehousePalletSelect')?.value;
                    close(
                        pallets.find((pallet) => String(pallet.id) === String(selectedId)) || null,
                    );
                }
            });
            document.body.appendChild(backdrop);
            backdrop.querySelector('#warehousePalletSelect')?.focus();
        });
    }

    async function runErrorItemAction(item, action) {
        const createDepartmentOrder = action === 'send' && !hasActiveDepartmentOrderForItem(item);
        let selectedPallet = null;
        if (action === 'pallet') {
            selectedPallet = await chooseWarehousePallet();
            if (!selectedPallet) return;
        }

        const endpoints = {
            delete: {
                method: 'DELETE',
                url: `/api/warehouse-orders/${encodeURIComponent(state.orderId)}/items/${encodeURIComponent(item.id)}/error`,
                confirm: `Usunąć ${itemLabel(item)} z dostarczenia do klienta? Tej pozycji nie będzie już w zamówieniu magazynowym.`,
                title: 'Usunąć z zamówienia?',
                success: 'Pozycja usunięta z zamówienia.',
            },
            send: {
                method: 'POST',
                url: `/api/warehouse-orders/${encodeURIComponent(state.orderId)}/items/${encodeURIComponent(item.id)}/send-to-department`,
                body: { createIfMissing: createDepartmentOrder },
                confirm: createDepartmentOrder
                    ? `Dla działu ${item.departmentName || item.department || '-'} nie ma aktywnego zamówienia działowego. Utworzyć je i wysłać tam ${itemLabel(item)}?`
                    : `Wysłać ${itemLabel(item)} z powrotem do aktywnego zamówienia działowego?`,
                title: 'Wysłać do działu?',
                success: createDepartmentOrder
                    ? 'Utworzono zamówienie działowe i wysłano pozycję.'
                    : 'Pozycja wysłana do działu.',
            },
            pallet: {
                method: 'POST',
                url: `/api/warehouse-orders/${encodeURIComponent(state.orderId)}/items/${encodeURIComponent(item.id)}/add-to-warehouse-pallet`,
                body: { palletId: selectedPallet?.id },
                confirm: `Dodać ${itemLabel(item)} do palety ${selectedPallet?.name || '-'} i oznaczyć jako zebrane?`,
                title: 'Dodać do palety?',
                success: 'Pozycja dodana do palety magazynowej.',
            },
        };
        const config = endpoints[action];
        if (!config) return;

        const confirmed = await confirmStatusChange(config.confirm, {
            title: config.title,
            confirmText: 'Potwierdzam',
        });
        if (!confirmed) return;

        try {
            await fetchJson(config.url, {
                method: config.method,
                ...(config.body ? { body: JSON.stringify(config.body) } : {}),
            });
            await loadOrder({ showLoading: false, preserveScroll: true });
            showMessage(config.success, 'success');
        } catch (error) {
            if (error.details?.requiresCreation && action === 'send' && !createDepartmentOrder) {
                const confirmedCreate = await confirmStatusChange(error.message, {
                    title: 'Utworzyć zamówienie działowe?',
                    confirmText: 'Utwórz i wyślij',
                });
                if (confirmedCreate) {
                    await fetchJson(config.url, {
                        method: config.method,
                        body: JSON.stringify({ createIfMissing: true }),
                    });
                    await loadOrder({ showLoading: false, preserveScroll: true });
                    showMessage('Utworzono zamówienie działowe i wysłano pozycję.', 'success');
                }
                return;
            }
            showMessage(error.message, 'error');
        }
    }

    function closeItemActionsModal(backdrop) {
        backdrop?.remove();
    }

    function openItemActionsModal(itemId) {
        const item = findOrderItem(itemId);
        if (!item || isOrderReadOnly()) return;
        const hasPartialAction =
            item.status === NOT_COLLECTED_STATUS && (Number(item.quantity) || 0) > 1;

        const backdrop = document.createElement('div');
        backdrop.className = 'modal-backdrop open';
        backdrop.setAttribute('aria-hidden', 'false');
        backdrop.innerHTML = `
            <div class="modal" role="dialog" aria-modal="true" aria-labelledby="itemActionsTitle">
                <div class="modal-header">
                    <h2 class="modal-title" id="itemActionsTitle">Akcje pozycji</h2>
                </div>
                <div class="modal-body">
                    <div class="sku">${escapeHtml(itemLabel(item))}</div>
                    ${item.errorReason ? `<p class="item-error-reason">${escapeHtml(item.errorReason)}</p>` : ''}
                    ${
                        hasPartialAction
                            ? `
                        <div class="item-actions-list">
                            <button class="btn" type="button" data-partial-action>${icon('split')} Zrealizuj częściowo</button>
                        </div>
                    `
                            : ''
                    }
                    ${
                        item.status === ERROR_STATUS && !isSmallOrder()
                            ? `
                        <div class="item-actions-list">
                            <button class="btn btn-danger" type="button" data-error-action="delete">${icon('trash-2')} Usuń z zamówienia</button>
                            <button class="btn" type="button" data-error-action="send">${icon('send')} Wyślij do działu</button>
                            <button class="btn" type="button" data-error-action="pallet">${icon('package-plus')} Dodaj do palety magazynowej</button>
                        </div>
                    `
                            : !hasPartialAction
                              ? '<p>Brak dostępnych akcji.</p>'
                              : ''
                    }
                </div>
                <div class="modal-actions">
                    <button class="btn" type="button" data-close-item-actions>Zamknij</button>
                </div>
            </div>
        `;
        backdrop.addEventListener('click', (event) => {
            if (event.target === backdrop || event.target.closest('[data-close-item-actions]')) {
                closeItemActionsModal(backdrop);
            }
        });
        backdrop.querySelectorAll('[data-error-action]').forEach((button) => {
            button.addEventListener('click', async () => {
                const action = button.dataset.errorAction;
                closeItemActionsModal(backdrop);
                await runErrorItemAction(item, action);
            });
        });
        backdrop.querySelector('[data-partial-action]')?.addEventListener('click', async () => {
            closeItemActionsModal(backdrop);
            await openPartialCollectionModal(item.id);
        });
        document.body.appendChild(backdrop);
        refreshIcons();
        backdrop.querySelector('[data-close-item-actions]')?.focus();
    }

    function bindEvents() {
        elements.refreshBtn.addEventListener('click', loadOrder);
        elements.cancelArchiveBtn.addEventListener('click', closeArchiveModal);
        elements.confirmArchiveBtn.addEventListener('click', archiveOrder);

        elements.archiveModal.addEventListener('click', (event) => {
            if (event.target === elements.archiveModal) {
                closeArchiveModal();
            }
        });

        elements.closeSmallOrderBackwardStatusModalBtn?.addEventListener(
            'click',
            closeSmallOrderBackwardStatusModal,
        );

        elements.smallOrderBackwardStatusModal?.addEventListener('click', (event) => {
            if (event.target === elements.smallOrderBackwardStatusModal) {
                closeSmallOrderBackwardStatusModal();
            }
        });

        document.addEventListener('keydown', (event) => {
            if (event.key !== 'Escape') return;

            closeArchiveModal();
            closeSmallOrderBackwardStatusModal();
        });
    }

    function handleOrdersSocketUpdate(data) {
        if (data?.type === 'order_data_changed' && data.field === 'Paleta') {
            if (String(data.warehouseOrderId || '') !== String(state.orderId || '')) return;
            showWarehouseSocketToast(data);
            loadOrder({ showLoading: false, preserveScroll: true });
            return;
        }

        if (
            ![
                'department_order_ready',
                'department_order_deleted',
                'department_pallet_created',
                'department_pallet_deleted',
                'department_pallet_status_changed',
                'department_pallet_ready_changed',
                'department_pallet_type_changed',
                'department_pallet_data_changed',
                'warehouse_pallet_created',
                'warehouse_pallet_deleted',
                'warehouse_pallet_assigned',
                'warehouse_pallet_status_changed',
                'warehouse_pallet_ready_changed',
                'warehouse_pallet_type_changed',
                'warehouse_pallet_data_changed',
                'warehouse_pallet_assignment_removed',
                'warehouse_pallet_item_added',
                'warehouse_pallet_item_removed',
                'warehouse_package_created',
                'warehouse_package_deleted',
                'warehouse_package_data_changed',
                'warehouse_package_item_added',
                'warehouse_package_item_removed',
                'warehouse_package_finished',
                'warehouse_package_gls_label_generated',
                'warehouse_package_label_printed',
                'warehouse_order_status_changed',
                'warehouse_order_items_updated',
                'warehouse_order_item_completed',
                'warehouse_order_item_production_reopened',
                'warehouse_order_item_added_from_department',
                'warehouse_order_item_deleted',
                'warehouse_order_item_sent_to_department',
            ].includes(data?.type)
        )
            return;
        if (String(data.warehouseOrderId || '') !== String(state.orderId || '')) return;
        showWarehouseSocketToast(data);
        loadOrder({ showLoading: false, preserveScroll: true });
    }

    function initWarehouseSocket() {
        if (!window.appSocketClient?.getSocket || !state.orderId) return;

        window.appSocketClient
            .getSocket()
            .then((socket) => {
                socket.emit('page_presence', {
                    page: 'warehouse-order-detail',
                    tab: String(state.orderId),
                    clientId: window.appSocketClient?.getClientId?.() || null,
                });
                socket.on('orders_update', handleOrdersSocketUpdate);
                socket.on('warehouse_order_items_updated', handleOrdersSocketUpdate);
            })
            .catch((error) => {
                console.error('Warehouse detail socket error:', error);
            });
    }

    async function init() {
        cacheElements();
        bindEvents();
        initWarehouseSocket();
        refreshIcons();
        try {
            await loadStatuses();
            await loadOrder();
            openReadyForCollectionModal();
        } catch (error) {
            renderEmpty(error.message);
        }
    }

    document.addEventListener('DOMContentLoaded', init);
})();
