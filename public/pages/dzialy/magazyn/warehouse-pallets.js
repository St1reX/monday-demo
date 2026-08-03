(function () {
    const SERVER_URL = window.SERVER_URL || '';
    const state = {
        orderId: new URLSearchParams(window.location.search).get('id'),
        order: null,
        selectedPalletId: null,
        itemFilters: {
            search: '',
            department: '',
        },
        loading: false,
    };
    const elements = {};

    function getElement(id) {
        return document.getElementById(id);
    }

    function cacheElements() {
        elements.root = getElement('root');
        elements.pageTitle = getElement('pageTitle');
        elements.pageSubtitle = getElement('pageSubtitle');
        elements.detailLink = getElement('detailLink');
        elements.refreshBtn = getElement('refreshBtn');
        elements.packingListBtn = getElement('packingListBtn');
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

    const PALLET_STATUS = Object.freeze({
        IN_PROGRESS: 'in_progress',
        WAITING_FOR_DRIVER_PICKUP: 'waiting_for_driver_pickup',
        PICKED_UP_BY_DRIVER: 'picked_up_by_driver',
        DELIVERED_BY_DRIVER: 'delivered_by_driver',
    });
    const PALLET_STATUS_META = Object.freeze({
        [PALLET_STATUS.IN_PROGRESS]: { label: 'W trakcie', color: '#64748b' },
        [PALLET_STATUS.WAITING_FOR_DRIVER_PICKUP]: { label: 'Czeka na odbiór kierowcy', color: '#f59e0b' },
        [PALLET_STATUS.PICKED_UP_BY_DRIVER]: { label: 'Odebrana przez kierowcę', color: '#2563eb' },
        [PALLET_STATUS.DELIVERED_BY_DRIVER]: { label: 'Dostarczona przez kierowcę', color: '#10b981' },
    });

    function palletStatusCode(pallet) {
        const status = String(pallet?.statusCode || pallet?.status || '').trim();
        if (PALLET_STATUS_META[status]) return status;
        return pallet?.ready ? PALLET_STATUS.WAITING_FOR_DRIVER_PICKUP : PALLET_STATUS.IN_PROGRESS;
    }

    function palletStatusMeta(pallet) {
        const status = palletStatusCode(pallet);
        const fallback = PALLET_STATUS_META[status] || PALLET_STATUS_META[PALLET_STATUS.IN_PROGRESS];
        return {
            code: status,
            label: pallet?.statusLabel || fallback.label,
            color: pallet?.statusColor || fallback.color,
        };
    }

    function isPalletLocked(pallet) {
        return palletStatusCode(pallet) !== PALLET_STATUS.IN_PROGRESS;
    }

    function palletStatusBadge(pallet) {
        const meta = palletStatusMeta(pallet);
        return `<span class="pallet-status-badge status-${escapeHtml(meta.code)}" style="--status-color:${escapeHtml(meta.color)}"><span></span>${escapeHtml(meta.label)}</span>`;
    }

    function updatePackingListButton() {
        if (!elements.packingListBtn) return;
        elements.packingListBtn.hidden = isNoPalletsMode();
    }

    function palletStatusOptions(selectedStatus) {
        return Object.values(PALLET_STATUS).map((status) => {
            const meta = PALLET_STATUS_META[status] || PALLET_STATUS_META[PALLET_STATUS.IN_PROGRESS];
            return `<option value="${escapeHtml(status)}" ${status === selectedStatus ? 'selected' : ''}>${escapeHtml(meta.label)}</option>`;
        }).join('');
    }

    function formatWeight(value) {
        const number = Number(value);
        if (!Number.isFinite(number)) return '-';
        return `${number.toFixed(2).replace(/\.?0+$/, '')} kg`;
    }

    function formatDateTime(value) {
        if (!value) return 'Brak danych';
        const date = new Date(value);
        if (Number.isNaN(date.getTime())) return 'Brak danych';
        return new Intl.DateTimeFormat('pl-PL', {
            dateStyle: 'medium',
            timeStyle: 'short',
        }).format(date);
    }

    function formatTransportUser(name, id) {
        if (name) return name;
        return id ? `Użytkownik ID ${id}` : 'Brak danych';
    }

    function transportHistoryBadge(label, value, tone = '') {
        return `
            <div class="transport-history-badge ${tone}">
                <span>${escapeHtml(label)}</span>
                <strong>${escapeHtml(value)}</strong>
            </div>
        `;
    }

    function showMessage(message, type = 'info') {
        window.AppToasts?.show?.({ variant: type, message });
    }

    async function confirmAction(message, options = {}) {
        if (window.AppToasts?.confirm) return window.AppToasts.confirm(message, options);
        return window.confirm(message);
    }

    async function fetchJson(url, options = {}) {
        const response = await fetch(`${SERVER_URL}${url}`, {
            headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
            ...options,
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

    function getPallets() {
        return Array.isArray(state.order?.pallets) ? state.order.pallets : [];
    }

    function getSelectedPallet() {
        const pallets = getPallets();
        if (!pallets.length) return null;
        return pallets.find((pallet) => String(pallet.id) === String(state.selectedPalletId)) || pallets[0];
    }

    function departmentOrders() {
        return Array.isArray(state.order?.departmentProgress) ? state.order.departmentProgress : [];
    }

    function isNoPalletsMode() {
        return Boolean(state.order?.noPallets);
    }

    function isVirtualNoPalletItemsPallet(pallet) {
        return isNoPalletsMode() && String(pallet?.name || '').toUpperCase() === 'M01';
    }

    function normalizeSearch(value) {
        return String(value || '').trim().toLowerCase();
    }

    function palletFilterDepartments(pallet) {
        const byKey = new Map();
        [...(pallet?.items || []), ...(pallet?.availableItems || [])].forEach((item) => {
            const key = item.department || item.departmentName || '';
            if (!key) return;
            byKey.set(key, item.departmentName || item.department || key);
        });
        return [...byKey.entries()].sort((a, b) => a[1].localeCompare(b[1], 'pl'));
    }

    function itemMatchesFilters(item) {
        const search = normalizeSearch(state.itemFilters.search);
        const department = state.itemFilters.department;
        if (department && String(item.department || item.departmentName || '') !== department) return false;
        if (!search) return true;
        return [
            item.sku,
            item.model,
            item.orderNumber,
            item.departmentName,
            item.department,
            item.currentPalletName,
        ].some((value) => normalizeSearch(value).includes(search));
    }

    function originLabel(pallet) {
        return pallet?.ownerDepartmentId
            ? `Dział: ${pallet.ownerDepartmentName || pallet.ownerDepartment || '-'}`
            : 'Magazyn';
    }

    function eventDepartmentName(data) {
        return data?.departmentName || data?.department || 'dział';
    }

    function showSocketToast(data) {
        if (!window.AppToasts?.show) return;
        const type = data?.type;

        if (type === 'department_pallet_created') {
            window.AppToasts.show({
                variant: 'info',
                title: 'Utworzono paletę',
                message: `${data.palletName || 'Paleta'} została dodana w dziale ${eventDepartmentName(data)}.`,
            });
            return;
        }
        if (type === 'department_pallet_deleted') {
            window.AppToasts.show({
                variant: 'info',
                title: 'Usunięto paletę',
                message: `${data.palletName || 'Paleta'} została usunięta w dziale ${eventDepartmentName(data)}.`,
            });
            return;
        }
        if (type === 'department_pallet_status_changed' || type === 'department_pallet_ready_changed') {
            const ready = Boolean(data.ready);
            const statusLabel = data.statusLabel || (ready ? 'Czeka na odbiór kierowcy' : 'W trakcie');
            window.AppToasts.show({
                variant: ready ? 'success' : 'info',
                title: 'Zmieniono status palety',
                message: `${data.palletName || 'Paleta'} z działu ${eventDepartmentName(data)}: ${statusLabel}.`,
            });
            return;
        }
        if (type === 'department_pallet_type_changed') {
            window.AppToasts.show({
                variant: 'info',
                title: 'Zmieniono konstrukcję palety',
                message: `${data.palletName || 'Paleta'} z działu ${eventDepartmentName(data)} ma teraz typ ${data.palletType || '-'}.`,
            });
            return;
        }
        if (type === 'department_pallet_data_changed') {
            window.AppToasts.show({
                variant: 'info',
                title: 'Zmieniono dane palety',
                message: `${data.palletName || 'Paleta'} z działu ${eventDepartmentName(data)} została zaktualizowana.`,
            });
            return;
        }
        if (type === 'warehouse_order_item_production_reopened') {
            const itemName = data.item?.Model || data.item?.model || data.item?.SKU || data.item?.sku || 'pozycja';
            window.AppToasts.show({
                variant: 'warning',
                title: 'Cofnieto gotowosc pozycji',
                message: `${itemName} wrocila do produkcji dla dzialu ${eventDepartmentName(data)}.`,
            });
            return;
        }
        if (type === 'warehouse_order_item_added_from_department') {
            const itemName = data.item?.Model || data.item?.model || data.item?.SKU || data.item?.sku || 'pozycja';
            window.AppToasts.show({
                variant: 'info',
                title: 'Dodano pozycje',
                message: `${itemName} zostala dodana do zamowienia magazynowego przez dzial ${eventDepartmentName(data)}.`,
            });
            return;
        }
        if (type === 'warehouse_pallet_created') {
            window.AppToasts.show({
                variant: 'info',
                title: 'Utworzono paletę magazynową',
                message: `${data.palletName || 'Paleta'} została dodana.`,
            });
            return;
        }
        if (type === 'warehouse_pallet_deleted') {
            window.AppToasts.show({
                variant: 'info',
                title: 'Usunięto paletę magazynową',
                message: 'Paleta została usunięta.',
            });
            return;
        }
        if (type === 'warehouse_pallet_status_changed' || type === 'warehouse_pallet_ready_changed') {
            const ready = Boolean(data.ready);
            const statusLabel = data.statusLabel || (ready ? 'Czeka na odbiór kierowcy' : 'W trakcie');
            window.AppToasts.show({
                variant: ready ? 'success' : 'info',
                title: 'Zmieniono status palety magazynowej',
                message: `${data.palletName || 'Paleta'}: ${statusLabel}.`,
            });
            return;
        }
        if (type === 'warehouse_pallet_type_changed') {
            window.AppToasts.show({
                variant: 'info',
                title: 'Zmieniono konstrukcję palety',
                message: `${data.palletName || 'Paleta'} ma teraz typ ${data.palletType || '-'}.`,
            });
            return;
        }
        if (type === 'warehouse_pallet_data_changed') {
            window.AppToasts.show({
                variant: 'info',
                title: 'Zmieniono dane palety',
                message: `${data.palletName || 'Paleta'} została zaktualizowana.`,
            });
            return;
        }
        if (type === 'warehouse_pallet_assigned') {
            window.AppToasts.show({
                variant: 'info',
                title: 'Przypisano paletę do działu',
                message: `${data.palletName || 'Paleta'} została przypisana do ${eventDepartmentName(data)}.`,
            });
            return;
        }
        if (type === 'warehouse_pallet_assignment_removed') {
            window.AppToasts.show({
                variant: 'info',
                title: 'Usunięto przypisanie palety',
                message: `${data.palletName || 'Paleta'} została odpięta od ${eventDepartmentName(data)}.`,
            });
            return;
        }
        if (type === 'warehouse_pallet_item_added' || type === 'warehouse_pallet_item_removed') {
            window.AppToasts.show({
                variant: 'info',
                title: type === 'warehouse_pallet_item_added' ? 'Dodano pozycję do palety' : 'Wyjęto pozycję z palety',
                message: `${data.palletName || 'Paleta'} została zaktualizowana.`,
            });
            return;
        }
        if (type === 'order_data_changed' && data.field === 'Paleta') {
            window.AppToasts.show({
                variant: 'info',
                title: 'Zmieniono paletę pozycji',
                message: `Pozycja z zamówienia ${data.tab || '-'} została przepięta na paletę ${data.value || '[brak]'}.`,
            });
        }
    }

    function findPalletItem(itemId, sourceType = null) {
        return getPallets()
            .flatMap((pallet) => pallet.items || [])
            .find((item) =>
                String(item.id) === String(itemId) &&
                (!sourceType || String(item.sourceType || '') === String(sourceType))
            );
    }

    function findAvailableItem(pallet, itemId, sourceType = null) {
        return (pallet?.availableItems || []).find((item) =>
            String(item.id) === String(itemId) &&
            (!sourceType || String(item.sourceType || '') === String(sourceType))
        );
    }

    function blockedDetailsText(details) {
        const departments = Array.isArray(details?.departments) ? details.departments : [];
        if (!departments.length) return '';
        return departments.map((entry) => {
            const department = entry.departmentName || entry.department || 'dział';
            const orderNumber = entry.orderNumber || entry.orderId || '-';
            const quantity = Number(entry.quantity) || 0;
            return `${department}, zamówienie ${orderNumber}: ${entry.itemCount || 0} pozycji / ${quantity} szt.`;
        }).join('\n');
    }

    async function showInfoModal(message, details = null) {
        const detailsText = blockedDetailsText(details);
        const fullMessage = detailsText ? `${message}\n\n${detailsText}` : message;
        if (!document.body) {
            window.alert(fullMessage);
            return;
        }

        await new Promise((resolve) => {
            const backdrop = document.createElement('div');
            backdrop.className = 'app-dialog-backdrop visible';
            backdrop.setAttribute('role', 'presentation');
            backdrop.innerHTML = `
                <div class="app-dialog" role="dialog" aria-modal="true" aria-labelledby="palletInfoTitle" aria-describedby="palletInfoMessage">
                    <div class="app-dialog-header">
                        <div class="app-dialog-icon">!</div>
                        <h2 class="app-dialog-title" id="palletInfoTitle">Nie można wykonać akcji</h2>
                    </div>
                    <div class="app-dialog-body">
                        <p class="app-dialog-message" id="palletInfoMessage"></p>
                    </div>
                    <div class="app-dialog-actions">
                        <button class="app-dialog-btn primary" type="button">Rozumiem</button>
                    </div>
                </div>
            `;
            const messageNode = backdrop.querySelector('#palletInfoMessage');
            const button = backdrop.querySelector('button');
            messageNode.textContent = fullMessage;
            const close = () => {
                document.removeEventListener('keydown', handleKeydown);
                backdrop.remove();
                resolve();
            };
            const handleKeydown = (event) => {
                if (event.key === 'Escape' || event.key === 'Enter') {
                    event.preventDefault();
                    close();
                }
            };
            button.addEventListener('click', close);
            document.addEventListener('keydown', handleKeydown);
            document.body.appendChild(backdrop);
            button.focus();
        });
    }

    async function handleActionError(error) {
        if (error.status === 409 || error.details) {
            await showInfoModal(error.message, error.details);
            return;
        }
        showMessage(error.message, 'error');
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

    function renderSummary() {
        const pallets = getPallets();
        const ready = pallets.filter((pallet) => palletStatusCode(pallet) === PALLET_STATUS.DELIVERED_BY_DRIVER).length;
        const totalWeight = pallets.reduce((sum, pallet) => sum + (Number(pallet.summary?.totalWeightKg) || 0), 0);
        return `
            <div class="summary-grid">
                ${renderStat('boxes', pallets.length, 'Palety')}
                ${renderStat('check-circle-2', `${ready}/${pallets.length}`, 'Gotowe')}
                ${renderStat('weight', formatWeight(totalWeight), 'Waga razem')}
                ${renderStat('list-checks', departmentOrders().length, 'Zamówienia działowe')}
            </div>
        `;
    }

    function renderPalletList() {
        const pallets = getPallets();
        if (!pallets.length) return '<div class="empty">Brak palet.</div>';
        const selected = getSelectedPallet();
        return `
            <div class="pallet-list">
                ${pallets.map((pallet) => `
                    <button class="pallet-card ${String(selected?.id) === String(pallet.id) ? 'active' : ''} ${isPalletLocked(pallet) ? 'locked' : ''} ${isVirtualNoPalletItemsPallet(pallet) ? 'virtual-no-pallet' : ''}" type="button" data-select-pallet="${escapeHtml(pallet.id)}" style="--status-color:${escapeHtml(palletStatusMeta(pallet).color)}">
                        <span>
                            <strong>${escapeHtml(pallet.name)}</strong>
                            <small>${escapeHtml(isNoPalletsMode() ? 'Paleta wirtualna - tylko waga' : originLabel(pallet))}</small>
                            ${palletStatusBadge(pallet)}
                        </span>
                        <span>
                            <strong>${escapeHtml(formatWeight(pallet.summary?.totalWeightKg))}</strong>
                            <small>${escapeHtml(pallet.summary?.quantity || 0)} szt.</small>
                        </span>
                    </button>
                `).join('')}
            </div>
        `;
    }

    function renderCreatePalletForm() {
        if (isNoPalletsMode()) {
            return `
            <form class="pallet-form" id="createPalletForm">
                <div class="muted">Tryb bez palet: dodajesz pustą paletę z ręcznie podaną wagą.</div>
                <input class="input" name="manualWeightKg" type="number" step="0.01" min="0" placeholder="Waga palety kg" required>
                <button class="btn btn-primary" type="submit">${icon('plus')} Dodaj paletę</button>
            </form>
        `;
        }
        return `
            <form class="pallet-form" id="createPalletForm">
                <div class="muted">Nowa paleta magazynowa dostanie automatyczną nazwę M01, M02 itd.</div>
                <select class="select" name="type">
                    <option value="EuPaleta">EuPaleta (25kg)</option>
                    <option value="Skrzynia">Skrzynia (65kg)</option>
                </select>
                <input class="input" name="extraWeight" type="number" step="0.01" min="0" placeholder="Dodatkowa waga kg">
                <button class="btn btn-primary" type="submit">${icon('plus')} Dodaj paletę</button>
            </form>
        `;
    }

    function renderSidebar() {
        return `
            <aside class="panel">
                <div class="panel-header">
                    <div>
                        <h2 class="panel-title">Palety</h2>
                        <p class="muted">Magazynowe i działowe w tym masterze.</p>
                    </div>
                </div>
                <div class="panel-body">
                    ${renderCreatePalletForm()}
                    ${renderPalletList()}
                </div>
            </aside>
        `;
    }

    function unassignedDepartmentOrders(pallet) {
        const assigned = new Set((pallet?.assignments || []).map((assignment) => String(assignment.orderId)));
        return departmentOrders().filter((order) => !assigned.has(String(order.id)));
    }

    function renderAssignments(pallet) {
        const assignments = Array.isArray(pallet?.assignments) ? pallet.assignments : [];
        const options = unassignedDepartmentOrders(pallet);
        const locked = isPalletLocked(pallet);
        return `
            <div class="section">
                <div class="section-header">
                    <h3 class="section-title">Przypisania</h3>
                </div>
                <div class="panel-body">
                    <div class="assignment-list">
                        ${assignments.length ? assignments.map((assignment) => `
                            <div class="assignment-badge">
                                <div class="assignment-copy">
                                    <strong>${escapeHtml(assignment.departmentName || assignment.department || '-')}</strong>
                                    <small>${escapeHtml(assignment.orderNumber || assignment.orderId || '-')}</small>
                                </div>
                                <button type="button" title="${locked ? 'Paleta jest zablokowana' : 'Usuń przypisanie'}" data-remove-assignment="${escapeHtml(assignment.orderId)}" ${locked ? 'disabled' : ''}>
                                    ${icon('trash-2')}
                                </button>
                            </div>
                        `).join('') : '<span class="muted">Brak przypisań.</span>'}
                    </div>
                    <form class="assign-form" id="assignPalletForm" style="margin-top:0.75rem">
                        <select class="select" name="orderId" ${options.length && !locked ? '' : 'disabled'}>
                            ${options.length ? options.map((order) => `
                                <option value="${escapeHtml(order.id)}">
                                    ${escapeHtml(order.departmentName || order.department || '-')} - ${escapeHtml(order.orderNumber || order.id)}
                                </option>
                            `).join('') : '<option>Brak zamówień do przypisania</option>'}
                        </select>
                        <button class="btn" type="submit" ${options.length && !locked ? '' : 'disabled'}>${icon('send')} Przypisz do zamówienia</button>
                    </form>
                </div>
            </div>
        `;
    }

    function renderItemsFilters(pallet) {
        const departments = palletFilterDepartments(pallet);
        return `
            <div class="items-filterbar">
                <div class="filter-search">
                    ${icon('search')}
                    <input id="palletItemsSearch" type="search" value="${escapeHtml(state.itemFilters.search)}" placeholder="Filtruj SKU, model, zamówienie">
                </div>
                <select class="select" id="palletItemsDepartmentFilter" aria-label="Filtr działu">
                    <option value="">Wszystkie działy</option>
                    ${departments.map(([value, label]) => `
                        <option value="${escapeHtml(value)}" ${state.itemFilters.department === value ? 'selected' : ''}>
                            ${escapeHtml(label)}
                        </option>
                    `).join('')}
                </select>
            </div>
        `;
    }

    function palletItemProductKey(item) {
        return item.productId
            ? `${item.sourceType || ''}:product:${item.productId}`
            : `${item.sourceType || ''}:sku:${item.sku || ''}:${item.model || ''}:${item.orderNumber || ''}`;
    }

    function palletSplitSummary(item, sourceItems) {
        const key = palletItemProductKey(item);
        const group = sourceItems.filter((entry) => palletItemProductKey(entry) === key);
        if (group.length < 2) return '';

        return 'Produkt częściowo zrealizowany';
    }

    function renderItemsTable(pallet) {
        const sourceItems = Array.isArray(pallet?.items) ? pallet.items : [];
        const items = sourceItems.filter(itemMatchesFilters);
        const locked = isPalletLocked(pallet);
        if (!sourceItems.length) return '<div class="empty">Na tej palecie nie ma produktów.</div>';
        if (!items.length) return '<div class="empty">Brak produktów pasujących do filtra.</div>';
        return `
            <div class="table-wrap">
                <table>
                    <thead>
                        <tr>
                            <th>Produkt</th>
                            <th>Dział</th>
                            <th>Zamówienie</th>
                            <th>Ilość</th>
                            <th>Waga</th>
                            <th>Akcje</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${items.map((item) => {
                            const splitSummary = palletSplitSummary(item, sourceItems);
                            return `
                            <tr>
                                <td><div class="sku">${escapeHtml(item.sku || '-')}</div><div class="muted">${escapeHtml(item.model || '-')}</div>${splitSummary ? `<div class="split-item-note">${escapeHtml(splitSummary)}</div>` : ''}</td>
                                <td>${escapeHtml(item.departmentName || item.department || '-')}</td>
                                <td>${escapeHtml(item.orderNumber || '-')}</td>
                                <td>${escapeHtml(item.quantity || 0)}</td>
                                <td>${escapeHtml(formatWeight(item.totalWeightKg))}</td>
                                <td><button class="btn btn-icon" type="button" title="${locked ? 'Paleta jest zablokowana' : 'Wyjmij z palety'}" data-remove-item="${escapeHtml(item.id)}" data-source-type="${escapeHtml(item.sourceType || '')}" data-last-modified="${escapeHtml(item.lastModified || '')}" ${locked ? 'disabled' : ''}>${icon('minus')}</button></td>
                            </tr>
                        `;
                        }).join('')}
                    </tbody>
                </table>
            </div>
        `;
    }

    function renderAvailableItems(pallet) {
        const sourceItems = Array.isArray(pallet?.availableItems) ? pallet.availableItems : [];
        const items = sourceItems.filter(itemMatchesFilters);
        const locked = isPalletLocked(pallet);
        if (!sourceItems.length) return '<div class="empty">Brak produktów możliwych do dodania dla tej palety.</div>';
        if (!items.length) return '<div class="empty">Brak produktów pasujących do filtra.</div>';
        return `
            <div class="table-wrap">
                <table>
                    <thead>
                        <tr>
                            <th>Produkt</th>
                            <th>Dział</th>
                            <th>Zamówienie</th>
                            <th>Ilość</th>
                            <th>Obecna paleta</th>
                            <th>Akcje</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${items.map((item) => {
                            const splitSummary = palletSplitSummary(item, sourceItems);
                            return `
                            <tr>
                                <td><div class="sku">${escapeHtml(item.sku || '-')}</div><div class="muted">${escapeHtml(item.model || '-')}</div>${splitSummary ? `<div class="split-item-note">${escapeHtml(splitSummary)}</div>` : ''}</td>
                                <td>${escapeHtml(item.departmentName || item.department || '-')}</td>
                                <td>${escapeHtml(item.orderNumber || '-')}</td>
                                <td>${escapeHtml(item.quantity || 0)}</td>
                                <td>${escapeHtml(item.currentPalletName || '-')}</td>
                                <td><button class="btn btn-icon" type="button" title="${locked ? 'Paleta jest zablokowana' : 'Dodaj do palety'}" data-add-item="${escapeHtml(item.id)}" data-source-type="${escapeHtml(item.sourceType || '')}" data-last-modified="${escapeHtml(item.lastModified || '')}" ${locked ? 'disabled' : ''}>${icon('plus')}</button></td>
                            </tr>
                        `;
                        }).join('')}
                    </tbody>
                </table>
            </div>
        `;
    }

    function renderSelectedPallet() {
        const pallet = getSelectedPallet();
        if (!pallet) {
            return '<section class="panel"><div class="empty">Dodaj albo wybierz paletę.</div></section>';
        }
        const noPalletsNotice = isNoPalletsMode()
            ? `<div class="empty">${isVirtualNoPalletItemsPallet(pallet)
                ? 'To paleta M01 z przypisanymi pozycjami. Jej waga jest ręczna, tak samo jak waga pozostałych palet w tym trybie.'
                : 'Ta paleta jest pusta, bo zamówienie jest zbierane bez palet. Pozycje są przypisane do M01, a tutaj trzymamy tylko ręczną wagę.'}</div>`
            : '';
        return `
            <section class="panel ${isPalletLocked(pallet) ? 'locked-panel' : ''}">
                <div class="panel-header">
                    <div>
                        <h2 class="panel-title">${escapeHtml(pallet.name)}</h2>
                        <p class="muted">${escapeHtml(isNoPalletsMode() ? 'Tryb bez palet' : originLabel(pallet))}</p>
                        ${palletStatusBadge(pallet)}
                    </div>
                    <div class="actions">
                        <button class="btn" id="transportHistoryBtn" type="button">${icon('history')} Historia dostarczenia</button>
                        <button class="btn" id="editPalletDataBtn" type="button">${icon('pencil')} ${isNoPalletsMode() ? 'Edytuj wagę/status' : 'Edytuj dane/status'}</button>
                        <button class="btn btn-danger" id="deletePalletBtn" type="button" ${isPalletLocked(pallet) ? 'disabled' : ''}>${icon('trash-2')} Usuń paletę</button>
                    </div>
                </div>
                <div class="panel-body">
                    <div class="detail-grid">
                        ${renderStat('package', pallet.summary?.quantity || 0, 'Sztuki')}
                        ${renderStat('box', formatWeight(pallet.summary?.baseWeightKg), 'Konstrukcja')}
                        ${renderStat('weight', formatWeight(pallet.summary?.productsWeightKg), 'Waga produktów')}
                        ${isNoPalletsMode() ? renderStat('scale', formatWeight(pallet.manualWeightKg), 'Waga ręczna') : renderStat('scale', formatWeight(pallet.extraWeight), 'Dodatkowa waga')}
                        ${renderStat('boxes', formatWeight(pallet.summary?.totalWeightKg), 'Razem')}
                    </div>
                    ${noPalletsNotice}
                    ${renderAssignments(pallet)}
                    ${renderItemsFilters(pallet)}
                    <div class="section">
                        <div class="section-header"><h3 class="section-title">Produkty na palecie</h3></div>
                        ${renderItemsTable(pallet)}
                    </div>
                    <div class="section">
                        <div class="section-header"><h3 class="section-title">Produkty możliwe do dodania</h3></div>
                        ${renderAvailableItems(pallet)}
                    </div>
                </div>
            </section>
        `;
    }

    function render() {
        if (!state.order) {
            elements.root.innerHTML = '<div class="empty">Nie znaleziono zamówienia.</div>';
            return;
        }
        const selected = getSelectedPallet();
        if (selected) state.selectedPalletId = selected.id;
        elements.pageTitle.textContent = `Palety: ${state.order.orderNumber || state.order.id}`;
        elements.pageSubtitle.textContent = state.order.company || 'Magazyn';
        elements.detailLink.href = `/dzialy/magazyn/warehouse-order-detail.html?id=${encodeURIComponent(state.orderId)}`;
        updatePackingListButton();
        elements.root.innerHTML = `
            ${state.order.noPallets ? `
                <div class="no-pallet-mode-banner">
                    <div class="no-pallet-mode-banner-icon">${icon('triangle-alert')}</div>
                    <div>
                        <strong>Zamówienie zbierane bez palet</strong>
                        <span>Pozycje są przypisane do M01 tylko porządkowo. Waga M01 oraz każdej kolejnej palety jest ustawiana ręcznie.</span>
                    </div>
                </div>
            ` : ''}
            ${renderSummary()}
            <div class="layout">
                ${renderSidebar()}
                ${renderSelectedPallet()}
            </div>
        `;
        bindDynamicEvents();
        refreshIcons();
    }

    async function loadOrder({ showLoading = true } = {}) {
        if (!state.orderId) {
            elements.root.innerHTML = '<div class="empty">Brak identyfikatora zamówienia.</div>';
            return;
        }
        if (showLoading) elements.root.innerHTML = '<div class="empty">Ładowanie...</div>';
        state.order = await fetchJson(`/api/warehouse-orders/${encodeURIComponent(state.orderId)}`);
        render();
    }

    function bindDynamicEvents() {
        getElement('createPalletForm')?.addEventListener('submit', createPallet);
        getElement('assignPalletForm')?.addEventListener('submit', assignPallet);
        getElement('deletePalletBtn')?.addEventListener('click', deletePallet);
        getElement('transportHistoryBtn')?.addEventListener('click', openTransportHistoryModal);
        getElement('editPalletDataBtn')?.addEventListener('click', openEditPalletModal);
        getElement('palletItemsSearch')?.addEventListener('input', (event) => {
            state.itemFilters.search = event.currentTarget.value;
            render();
        });
        getElement('palletItemsDepartmentFilter')?.addEventListener('change', (event) => {
            state.itemFilters.department = event.currentTarget.value;
            render();
        });
        elements.root.querySelectorAll('[data-select-pallet]').forEach((button) => {
            button.addEventListener('click', () => {
                state.selectedPalletId = button.dataset.selectPallet;
                render();
            });
        });
        elements.root.querySelectorAll('[data-remove-assignment]').forEach((button) => {
            button.addEventListener('click', () => removeAssignment(button.dataset.removeAssignment));
        });
        elements.root.querySelectorAll('[data-add-item]').forEach((button) => {
            button.addEventListener('click', () => addItem(button.dataset.addItem, button.dataset.sourceType, button.dataset.lastModified));
        });
        elements.root.querySelectorAll('[data-remove-item]').forEach((button) => {
            button.addEventListener('click', () => removeItem(button.dataset.removeItem, button.dataset.sourceType, button.dataset.lastModified));
        });
    }

    async function createPallet(event) {
        event.preventDefault();
        const formData = new FormData(event.currentTarget);
        try {
            const pallet = await fetchJson(`/api/warehouse-orders/${encodeURIComponent(state.orderId)}/pallets`, {
                method: 'POST',
                body: JSON.stringify({
                    type: formData.get('type'),
                    extraWeight: formData.get('extraWeight'),
                    manualWeightKg: formData.get('manualWeightKg'),
                }),
            });
            state.selectedPalletId = pallet.id;
            await loadOrder({ showLoading: false });
            showMessage('Paleta dodana.', 'success');
        } catch (error) {
            await handleActionError(error);
        }
    }

    async function deletePallet() {
        const pallet = getSelectedPallet();
        if (!pallet) return;
        if (isPalletLocked(pallet)) {
            showMessage('Paleta jest zgłoszona do kierowcy i nie można jej usunąć.', 'warning');
            return;
        }
        const ok = await confirmAction(`Usunąć paletę ${pallet.name}?`, {
            title: 'Usunąć paletę?',
            confirmText: 'Usuń',
        });
        if (!ok) return;
        try {
            await fetchJson(`/api/warehouse-orders/${encodeURIComponent(state.orderId)}/pallets/${encodeURIComponent(pallet.id)}`, {
                method: 'DELETE',
            });
            state.selectedPalletId = null;
            await loadOrder({ showLoading: false });
            showMessage('Paleta usunięta.', 'success');
        } catch (error) {
            await handleActionError(error);
        }
    }

    function openEditPalletModal() {
        const pallet = getSelectedPallet();
        if (!pallet) return;
        const noPalletsMode = isNoPalletsMode();
        getElement('editPalletType').value = pallet.type || 'EuPaleta';
        getElement('editPalletExtraWeight').value = noPalletsMode ? (pallet.manualWeightKg ?? '') : (pallet.extraWeight || '');
        getElement('editPalletStatus').innerHTML = palletStatusOptions(palletStatusCode(pallet));
        getElement('editPalletTypeField').style.display = noPalletsMode ? 'none' : '';
        getElement('editPalletModalHint').textContent = noPalletsMode
            ? 'Tryb bez palet: zmieniasz ręczną wagę palety oraz status.'
            : 'Typ konstrukcji wpływa na wagę całkowitą. Status możesz zmienić ręcznie.';
        const weightField = getElement('editPalletExtraWeightField');
        if (weightField?.firstChild) {
            weightField.firstChild.textContent = noPalletsMode ? 'Waga palety kg' : 'Dodatkowa waga kg';
        }
        getElement('editPalletType').disabled = false;
        getElement('editPalletExtraWeight').disabled = false;
        getElement('editPalletModal').classList.add('show');
        (noPalletsMode ? getElement('editPalletExtraWeight') : getElement('editPalletType')).focus();
    }

    function closeEditPalletModal() {
        getElement('editPalletModal')?.classList.remove('show');
    }

    function openTransportHistoryModal() {
        const pallet = getSelectedPallet();
        if (!pallet) return;
        getElement('transportHistoryTitle').textContent = `Historia dostarczenia: ${pallet.name || 'Paleta'}`;
        getElement('transportHistoryBody').innerHTML = `
            ${transportHistoryBadge('Gotowa do transportu', formatDateTime(pallet.readyForTransportAt), 'waiting')}
            ${transportHistoryBadge('Odebrana przez', formatTransportUser(pallet.pickedUpBy, pallet.pickedUpById), 'picked')}
            ${transportHistoryBadge('Odebrana o', formatDateTime(pallet.pickedUpAt), 'picked')}
            ${transportHistoryBadge('Dostarczona przez', formatTransportUser(pallet.deliveredBy, pallet.deliveredById), 'delivered')}
            ${transportHistoryBadge('Dostarczona o', formatDateTime(pallet.deliveredAt), 'delivered')}
        `;
        getElement('transportHistoryModal').classList.add('show');
        getElement('closeTransportHistoryModal')?.focus();
    }

    function closeTransportHistoryModal() {
        getElement('transportHistoryModal')?.classList.remove('show');
    }

    async function savePalletData(event) {
        event.preventDefault();
        const pallet = getSelectedPallet();
        if (!pallet) return;
        const formData = new FormData(event.currentTarget);
        const payload = {
            status: formData.get('status'),
            notifyDrivers: false,
            type: formData.get('type'),
            extraWeight: formData.get('extraWeight'),
            manualWeightKg: isNoPalletsMode() ? formData.get('extraWeight') : undefined,
        };
        try {
            await fetchJson(`/api/warehouse-orders/${encodeURIComponent(state.orderId)}/pallets/${encodeURIComponent(pallet.id)}`, {
                method: 'PATCH',
                body: JSON.stringify(payload),
            });
            closeEditPalletModal();
            await loadOrder({ showLoading: false });
            showMessage('Paleta zapisana.', 'success');
        } catch (error) {
            await handleActionError(error);
        }
    }

    async function assignPallet(event) {
        event.preventDefault();
        const pallet = getSelectedPallet();
        if (!pallet) return;
        if (isPalletLocked(pallet)) {
            showMessage('Paleta jest zgłoszona do kierowcy i nie można zmieniać przypisań.', 'warning');
            return;
        }
        const orderId = new FormData(event.currentTarget).get('orderId');
        if (!orderId) return;
        try {
            await fetchJson(`/api/warehouse-orders/${encodeURIComponent(state.orderId)}/pallets/${encodeURIComponent(pallet.id)}/assign`, {
                method: 'POST',
                body: JSON.stringify({ orderId }),
            });
            await loadOrder({ showLoading: false });
            showMessage('Przypisanie dodane.', 'success');
        } catch (error) {
            await handleActionError(error);
        }
    }

    async function removeAssignment(orderId) {
        const pallet = getSelectedPallet();
        if (!pallet) return;
        if (isPalletLocked(pallet)) {
            showMessage('Paleta jest zgłoszona do kierowcy i nie można zmieniać przypisań.', 'warning');
            return;
        }
        const assignment = (pallet.assignments || []).find((item) => String(item.orderId) === String(orderId));
        const label = assignment?.departmentName || assignment?.department || 'działu';
        const ok = await confirmAction(`Usunąć przypisanie palety ${pallet.name} do ${label}?`, {
            title: 'Usunąć przypisanie?',
            confirmText: 'Usuń',
        });
        if (!ok) return;
        try {
            await fetchJson(`/api/warehouse-orders/${encodeURIComponent(state.orderId)}/pallets/${encodeURIComponent(pallet.id)}/assign/${encodeURIComponent(orderId)}`, {
                method: 'DELETE',
            });
            await loadOrder({ showLoading: false });
            showMessage('Przypisanie usunięte.', 'success');
        } catch (error) {
            await handleActionError(error);
        }
    }

    async function addItem(itemId, sourceType = null, timestamp = null) {
        const pallet = getSelectedPallet();
        if (!pallet) return;
        if (isPalletLocked(pallet)) {
            showMessage('Paleta jest zgłoszona do kierowcy i nie można dodawać pozycji.', 'warning');
            return;
        }
        const item = findAvailableItem(pallet, itemId, sourceType);
        try {
            await fetchJson(`/api/warehouse-orders/${encodeURIComponent(state.orderId)}/pallets/${encodeURIComponent(pallet.id)}/items`, {
                method: 'POST',
                body: JSON.stringify({ itemId, sourceType, timestamp: timestamp || item?.lastModified || null }),
            });
            await loadOrder({ showLoading: false });
        } catch (error) {
            await handleActionError(error);
        }
    }

    async function removeItem(itemId, sourceType = null, timestamp = null) {
        const pallet = getSelectedPallet();
        if (!pallet) return;
        if (isPalletLocked(pallet)) {
            showMessage('Paleta jest zgłoszona do kierowcy i nie można zdejmować pozycji.', 'warning');
            return;
        }
        const item = findPalletItem(itemId, sourceType);
        const willBecomeError = item?.sourceType === 'warehouse' && departmentOrders().length > 0;
        if (willBecomeError) {
            const label = [item.sku, item.model].filter(Boolean).join(' - ') || 'tę pozycję';
            const ok = await confirmAction(
                `Zdjęcie ${label} z palety magazynowej po podziale oznaczy tę pozycję jako Błąd. Kontynuować?`,
                {
                    title: 'Pozycja trafi w Błąd',
                    confirmText: 'Tak, zdejmij',
                },
            );
            if (!ok) return;
        }
        try {
            await fetchJson(`/api/warehouse-orders/${encodeURIComponent(state.orderId)}/pallets/${encodeURIComponent(pallet.id)}/items/${encodeURIComponent(itemId)}`, {
                method: 'DELETE',
                body: JSON.stringify({ sourceType, timestamp: timestamp || item?.lastModified || null }),
            });
            await loadOrder({ showLoading: false });
        } catch (error) {
            await handleActionError(error);
        }
    }

    function safeSheetName(name, index, usedNames) {
        const fallback = `Paleta${index + 1}`;
        const base = String(name || fallback).replace(/[\\/?*\[\]:]/g, '').slice(0, 31) || fallback;
        let sheetName = base;
        let suffix = 1;
        while (usedNames.has(sheetName)) {
            const postfix = `_${suffix}`;
            sheetName = `${base.slice(0, Math.max(0, 31 - postfix.length))}${postfix}`;
            suffix += 1;
        }
        usedNames.add(sheetName);
        return sheetName;
    }

    function exportPackingList() {
        if (!window.XLSX) {
            showMessage('Brak biblioteki XLSX.', 'error');
            return;
        }
        const pallets = getPallets();
        if (!pallets.length) {
            showMessage('Brak palet do eksportu.', 'error');
            return;
        }
        const workbook = window.XLSX.utils.book_new();
        const usedNames = new Set();
        const header = ['Model', 'SKU', 'Numer Kontrahenta', 'Ilość'];
        pallets.forEach((pallet, index) => {
            const rows = (pallet.items || []).map((item) => [
                item.model || '',
                item.sku || '',
                item.contractorNumber || '',
                item.quantity || 0,
            ]);
            const worksheet = window.XLSX.utils.aoa_to_sheet([header, ...rows]);
            window.XLSX.utils.book_append_sheet(workbook, worksheet, safeSheetName(pallet.name, index, usedNames));
        });
        const orderNumber = String(state.order?.orderNumber || state.orderId || 'master').replace(/[\\/?*\[\]:]/g, '-');
        const dateStamp = new Date().toISOString().split('T')[0];
        window.XLSX.writeFile(workbook, `Packing_List_${orderNumber}_${dateStamp}.xlsx`);
    }

    function handleSocketUpdate(data) {
        const relevantTypes = new Set([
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
            'warehouse_order_item_production_reopened',
            'warehouse_order_item_added_from_department',
        ]);
        if (data?.type === 'order_data_changed' && data.field === 'Paleta') {
            if (String(data.warehouseOrderId || '') !== String(state.orderId || '')) return;
            showSocketToast(data);
            loadOrder({ showLoading: false }).catch((error) => showMessage(error.message, 'error'));
            return;
        }
        if (!relevantTypes.has(data?.type)) return;
        if (String(data.warehouseOrderId || '') !== String(state.orderId || '')) return;
        showSocketToast(data);
        loadOrder({ showLoading: false }).catch((error) => showMessage(error.message, 'error'));
    }

    function initSocket() {
        if (!window.appSocketClient?.getSocket || !state.orderId) return;
        window.appSocketClient.getSocket().then((socket) => {
            socket.emit('page_presence', {
                page: 'warehouse-pallets',
                tab: String(state.orderId),
            });
            socket.on('orders_update', handleSocketUpdate);
        }).catch((error) => console.error('Warehouse pallets socket error:', error));
    }

    async function init() {
        cacheElements();
        elements.refreshBtn.addEventListener('click', () => loadOrder({ showLoading: true }));
        elements.packingListBtn.addEventListener('click', exportPackingList);
        getElement('editPalletForm').addEventListener('submit', savePalletData);
        getElement('closeEditPalletModal').addEventListener('click', closeEditPalletModal);
        getElement('cancelEditPalletModal').addEventListener('click', closeEditPalletModal);
        getElement('closeTransportHistoryModal').addEventListener('click', closeTransportHistoryModal);
        getElement('closeTransportHistoryModalFooter').addEventListener('click', closeTransportHistoryModal);
        getElement('editPalletModal').addEventListener('click', (event) => {
            if (event.target === getElement('editPalletModal')) closeEditPalletModal();
        });
        getElement('transportHistoryModal').addEventListener('click', (event) => {
            if (event.target === getElement('transportHistoryModal')) closeTransportHistoryModal();
        });
        initSocket();
        refreshIcons();
        try {
            await loadOrder();
        } catch (error) {
            elements.root.innerHTML = `<div class="empty">${escapeHtml(error.message)}</div>`;
        }
    }

    document.addEventListener('DOMContentLoaded', init);
})();
