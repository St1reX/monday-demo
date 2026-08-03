(function () {
    const SERVER_URL = window.SERVER_URL || '';
    const state = {
        orderId: new URLSearchParams(window.location.search).get('id'),
        order: null,
        selectedPackageId: null,
    };

    const elements = {};

    function getElement(id) {
        return document.getElementById(id);
    }

    function cacheElements() {
        ['pageTitle', 'pageSubtitle', 'detailsLink', 'refreshBtn', 'createPackageBtn', 'packageWeightInput', 'packagesList', 'packageDetails', 'message']
            .forEach((id) => {
                elements[id] = getElement(id);
            });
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

    async function fetchJson(url, options = {}) {
        const clientId = window.appSocketClient?.getClientId?.() || '';
        const response = await fetch(`${SERVER_URL}${url}`, {
            headers: {
                'Content-Type': 'application/json',
                ...(clientId ? { 'X-Client-Id': clientId } : {}),
                ...(options.headers || {}),
            },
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

    function showMessage(message, type = '') {
        elements.message.hidden = false;
        elements.message.textContent = message;
        elements.message.style.borderColor = type === 'error' ? '#fecdd3' : type === 'success' ? '#bbf7d0' : '#dce4ee';
        elements.message.style.color = type === 'error' ? '#be123c' : type === 'success' ? '#047857' : '#607086';
    }

    function showDemoToast(title, message) {
        if (window.AppToasts?.showToast) {
            window.AppToasts.showToast({
                title,
                message,
                variant: 'info',
                duration: 5200,
            });
            return;
        }
        if (window.AppToasts?.show) {
            window.AppToasts.show({
                title,
                message,
                variant: 'info',
            });
            return;
        }
        if (window.showToast) {
            window.showToast(message, 'info');
            return;
        }
        showMessage(message, 'success');
    }

    function clearMessage() {
        elements.message.hidden = true;
        elements.message.textContent = '';
    }

    function packages() {
        return Array.isArray(state.order?.packages) ? state.order.packages : [];
    }

    function selectedPackage() {
        const list = packages();
        if (!list.length) return null;
        return list.find((pkg) => String(pkg.id) === String(state.selectedPackageId)) || list[0];
    }

    function formatWeight(value) {
        const number = Number(value);
        if (!Number.isFinite(number)) return '-';
        return `${number.toFixed(2).replace(/\.?0+$/, '')} kg`;
    }

    function packageWeightLabel(pkg) {
        const manualWeight = pkg.manualWeightKg ?? null;
        const weight = pkg.weightKg ?? pkg.summary?.totalWeightKg ?? null;
        if (weight === null || weight === undefined || weight === '') return '-';
        const suffix = manualWeight === null || manualWeight === undefined ? ' (wyliczona)' : '';
        return `${formatWeight(weight)}${suffix}`;
    }

    function renderPackagesList() {
        const list = packages();
        if (!list.length) {
            elements.packagesList.innerHTML = '<div class="empty">Brak paczek.</div>';
            return;
        }
        const selected = selectedPackage();
        elements.packagesList.innerHTML = list.map((pkg) => `
            <button class="package-card ${String(selected?.id) === String(pkg.id) ? 'active' : ''}" type="button" data-select-package="${escapeHtml(pkg.id)}">
                <div class="package-card-header">
                    <strong>${escapeHtml(pkg.name)}</strong>
                    <span>${escapeHtml(pkg.summary?.quantity || 0)} szt.</span>
                </div>
                <p class="muted">${escapeHtml(pkg.statusLabel || (pkg.ready ? 'Gotowa' : 'Niegotowa'))}</p>
                <p class="muted">${escapeHtml(pkg.glsParcelNumber || 'Brak listu GLS')}</p>
            </button>
        `).join('');
    }

    function renderItemsTable(items, action) {
        if (!items.length) {
            return `<div class="empty">${action === 'add' ? 'Brak produktów możliwych do dodania dla tej paczki.' : 'W tej paczce nie ma produktów.'}</div>`;
        }
        return `
            <table>
                <thead>
                    <tr>
                        <th>Produkt</th>
                        <th>Dział</th>
                        <th>Ilość</th>
                        <th>${action === 'add' ? 'Obecna paczka' : 'Waga'}</th>
                        <th>Akcje</th>
                    </tr>
                </thead>
                <tbody>
                    ${items.map((item) => `
                        <tr>
                            <td>
                                <div class="sku">${escapeHtml(item.sku || '-')}</div>
                                <div class="muted">${escapeHtml(item.model || '-')}</div>
                            </td>
                            <td>${escapeHtml(item.departmentName || item.department || '-')}</td>
                            <td>${escapeHtml(item.quantity || 0)}</td>
                            <td>
                                ${escapeHtml(action === 'add' ? item.currentPackageName || '-' : formatWeight(item.totalWeightKg))}
                            </td>
                            <td>
                                <button class="btn btn-icon" type="button" title="${action === 'add' ? 'Dodaj do paczki' : 'Wyjmij z paczki'}" data-${action}-item="${escapeHtml(item.id)}">
                                    ${icon(action === 'add' ? 'plus' : 'minus')}
                                </button>
                            </td>
                        </tr>
                    `).join('')}
                </tbody>
            </table>
        `;
    }

    function renderPackageDetails() {
        const pkg = selectedPackage();
        if (!pkg) {
            elements.packageDetails.innerHTML = '<div class="empty">Dodaj pierwszą paczkę.</div>';
            refreshIcons();
            return;
        }
        elements.packageDetails.innerHTML = `
            <section class="panel">
                <div class="panel-header">
                    <div class="package-detail-heading">
                        <strong>${escapeHtml(pkg.name)}</strong>
                        <div class="package-detail-meta">
                            <span class="package-pill ${pkg.ready ? 'ready' : ''}">${escapeHtml(pkg.statusLabel || (pkg.ready ? 'Gotowa' : 'Niegotowa'))}</span>
                            <span class="package-pill">Waga: ${escapeHtml(packageWeightLabel(pkg))}</span>
                            <span class="package-pill">GLS: ${escapeHtml(pkg.glsParcelNumber || '-')}</span>
                        </div>
                    </div>
                    <div class="row-actions">
                        <button class="btn btn-primary" type="button" data-package-actions="${escapeHtml(pkg.id)}">${icon('settings-2')} Akcje</button>
                    </div>
                </div>
                <div class="panel-body">
                    <h3>W paczce</h3>
                    ${renderItemsTable(pkg.items || [], 'remove')}
                    <h3>Produkty możliwe do dodania</h3>
                    ${renderItemsTable(pkg.availableItems || [], 'add')}
                </div>
            </section>
        `;
        refreshIcons();
    }

    function closeCustomDialog(backdrop, value, resolve) {
        backdrop.remove();
        resolve(value);
    }

    function showResultModal({ success, title, message }) {
        if (window.AppDialogs?.alert) {
            return window.AppDialogs.alert(message, { title, confirmText: 'OK' });
        }
        if (window.AppToasts?.show) {
            window.AppToasts.show({
                variant: success ? 'success' : 'error',
                title,
                message,
                position: 'center',
            });
            return Promise.resolve(true);
        }
        window.alert(`${title}\n\n${message}`);
        return Promise.resolve(true);
    }

    function showBlockingModal({ title, message }) {
        const backdrop = document.createElement('div');
        backdrop.className = 'app-dialog-backdrop visible';
        backdrop.setAttribute('aria-hidden', 'false');
        backdrop.innerHTML = `
            <div class="app-dialog warehouse-package-blocking-dialog" role="dialog" aria-modal="true" aria-labelledby="blockingPackageModalTitle" aria-describedby="blockingPackageModalMessage">
                <div class="app-dialog-body">
                    <div class="package-dialog-spinner" aria-hidden="true"></div>
                    <h2 class="app-dialog-title" id="blockingPackageModalTitle">${escapeHtml(title)}</h2>
                    <p class="app-dialog-message" id="blockingPackageModalMessage">${escapeHtml(message)}</p>
                </div>
            </div>
        `;
        document.body.appendChild(backdrop);
        return () => {
            backdrop.remove();
        };
    }

    function hasPackageLabel(pkg) {
        return Boolean(pkg.glsLabelPath);
    }

    function packageLabelErrorMessage(error) {
        if (error?.details?.code === 'CONTRACTOR_ADDRESS_INCOMPLETE') {
            return `${error.message}. Uzupełnij minimalne dane adresowe firmy i wygeneruj etykietę ponownie.`;
        }
        if (error?.details?.code === 'CONTRACTOR_NOT_FOUND') {
            return `${error.message}. Dodaj firmę do listy kontrahentów albo popraw nazwę firmy w zamówieniu.`;
        }
        if (error?.details?.code === 'GLS_LABEL_MISSING') {
            return 'Paczka nie ma wygenerowanej etykiety GLS. Wygeneruj etykietę przed drukiem.';
        }
        if (error?.details?.code === 'GLS_LABEL_FILE_MISSING') {
            return 'Etykieta jest wpisana przy paczce, ale plik nie istnieje na serwerze. Wygeneruj etykietę ponownie przed drukiem.';
        }
        if (error?.details?.code === 'GLS_LABEL_PATH_INVALID') {
            return 'Etykieta ma nieprawidłową ścieżkę pliku. Wygeneruj etykietę ponownie przed drukiem.';
        }
        return error?.message || 'Nie udało się przygotować etykiety GLS.';
    }

    function choosePackageAction(pkg) {
        return new Promise((resolve) => {
            const backdrop = document.createElement('div');
            backdrop.className = 'app-dialog-backdrop visible';
            backdrop.setAttribute('aria-hidden', 'false');
            backdrop.innerHTML = `
                <div class="app-dialog package-actions-dialog" role="dialog" aria-modal="true" aria-labelledby="packageActionsTitle">
                    <div class="app-dialog-header">
                        <div class="app-dialog-icon">${icon('settings-2')}</div>
                        <h2 class="app-dialog-title" id="packageActionsTitle">Akcje paczki ${escapeHtml(pkg.name)}</h2>
                    </div>
                    <div class="app-dialog-body">
                        <div class="package-action-list">
                            <button class="package-action-button" type="button" data-action-choice="finish" ${pkg.ready ? 'disabled' : ''} data-autofocus>
                                <span class="package-action-icon">${icon('check-circle-2')}</span>
                                <span>
                                    <span class="package-action-title">Ukończ paczkę</span>
                                    <span class="package-action-copy">${hasPackageLabel(pkg) ? 'Zapisuje status i wysyła istniejącą etykietę do druku.' : 'Zapisuje status, generuje GLS i wysyła etykietę do druku.'}</span>
                                </span>
                            </button>
                            <button class="package-action-button" type="button" data-action-choice="gls">
                                <span class="package-action-icon">${icon('badge-check')}</span>
                                <span>
                                    <span class="package-action-title">Wygeneruj GLS</span>
                                    <span class="package-action-copy">Operacja może potrwać dłużej i zablokuje ekran na czas generowania.</span>
                                </span>
                            </button>
                            <button class="package-action-button" type="button" data-action-choice="print">
                                <span class="package-action-icon">${icon('printer')}</span>
                                <span>
                                    <span class="package-action-title">Drukuj etykietę</span>
                                    <span class="package-action-copy">Wysyła aktualną etykietę do kolejki druku.</span>
                                </span>
                            </button>
                            <button class="package-action-button" type="button" data-action-choice="weight">
                                <span class="package-action-icon">${icon('scale')}</span>
                                <span>
                                    <span class="package-action-title">Edytuj wagę</span>
                                    <span class="package-action-copy">Ustawia ręczną wagę paczki w kilogramach.</span>
                                </span>
                            </button>
                            <button class="package-action-button danger" type="button" data-action-choice="delete">
                                <span class="package-action-icon">${icon('trash-2')}</span>
                                <span>
                                    <span class="package-action-title">Usuń paczkę</span>
                                    <span class="package-action-copy">Usuwa paczkę z zamówienia magazynowego.</span>
                                </span>
                            </button>
                        </div>
                    </div>
                    <div class="app-dialog-actions">
                        <button class="app-dialog-btn secondary" type="button" data-dialog-close>Anuluj</button>
                    </div>
                </div>
            `;
            const close = (value) => closeCustomDialog(backdrop, value, resolve);
            backdrop.addEventListener('click', (event) => {
                if (event.target === backdrop || event.target.closest('[data-dialog-close]')) close(null);
                const choice = event.target.closest('[data-action-choice]');
                if (choice && !choice.disabled) close(choice.dataset.actionChoice);
            });
            document.body.appendChild(backdrop);
            refreshIcons();
            backdrop.querySelector('[data-autofocus]')?.focus();
        });
    }

    function confirmDeletePackage(pkg) {
        const message = `Ta operacja usunie paczkę ${pkg.name} z zamówienia magazynowego.`;
        if (window.AppDialogs?.confirm) {
            return window.AppDialogs.confirm(message, {
                title: 'Usunąć paczkę?',
                confirmText: 'Usuń',
                cancelText: 'Anuluj',
            });
        }
        return Promise.resolve(window.confirm(message));
    }

    function render() {
        if (!state.order) return;
        elements.pageTitle.textContent = `Paczki ${state.order.orderNumber || ''}`.trim();
        elements.pageSubtitle.textContent = state.order.company || 'Małe zamówienie magazynowe';
        elements.detailsLink.href = `/dzialy/magazyn/warehouse-order-detail.html?id=${encodeURIComponent(state.order.id)}`;
        renderPackagesList();
        renderPackageDetails();
        refreshIcons();
    }

    async function loadOrder() {
        clearMessage();
        const order = await fetchJson(`/api/warehouse-orders/${encodeURIComponent(state.orderId)}`);
        if (!order.isSmallOrder) {
            showMessage('Ten widok jest dostępny tylko dla małych zamówień.', 'error');
        }
        state.order = order;
        if (!state.selectedPackageId && packages().length) state.selectedPackageId = packages()[0].id;
        render();
    }

    async function createPackage() {
        try {
            const weight = elements.packageWeightInput.value || null;
            const pkg = await fetchJson(`/api/warehouse-orders/${encodeURIComponent(state.orderId)}/packages`, {
                method: 'POST',
                body: JSON.stringify({ weightKg: weight }),
            });
            state.selectedPackageId = pkg.id;
            elements.packageWeightInput.value = '';
            await loadOrder();
        } catch (error) {
            showMessage(error.message, 'error');
        }
    }

    async function packageAction(url, options = {}) {
        try {
            await fetchJson(url, options);
            await loadOrder();
            return true;
        } catch (error) {
            showMessage(error.message, 'error');
            return false;
        }
    }

    function confirmFinishPackage(pkg) {
        const message = hasPackageLabel(pkg)
            ? `Ukończenie paczki ${pkg.name} użyje istniejącej etykiety GLS i wyśle ją do druku.`
            : `Ukończenie paczki ${pkg.name} oznaczy paczkę jako gotową i spróbuje automatycznie wygenerować oraz wydrukować etykietę GLS. Jeśli brakuje danych adresowych firmy albo GLS zwróci błąd, paczka zostanie gotowa, ale etykieta nie zostanie wygenerowana ani wysłana do druku.`;
        if (window.AppDialogs?.confirm) {
            return window.AppDialogs.confirm(message, {
                title: 'Ukończyć paczkę?',
                confirmText: 'Ukończ',
                cancelText: 'Anuluj',
            });
        }
        return Promise.resolve(window.confirm(message));
    }

    async function finishPackage(pkg) {
        const confirmed = await confirmFinishPackage(pkg);
        if (!confirmed) return;
        showDemoToast(
            'Demo: ukończenie paczki',
            'W pełnej wersji paczka zostałaby ukończona, etykieta GLS wygenerowana i wysłana do druku.',
        );
        return;
        const hasExistingLabel = hasPackageLabel(pkg);
        let packageWasFinished = false;
        const closeBlockingModal = showBlockingModal({
            title: 'Trwa kończenie paczki',
            message: hasExistingLabel
                ? 'Używamy istniejącej etykiety GLS i wysyłamy ją do druku. Nie zamykaj tej strony.'
                : 'Generujemy etykietę GLS i wysyłamy ją do druku. Nie zamykaj tej strony.',
        });
        try {
            await fetchJson(`/api/warehouse-orders/${encodeURIComponent(state.orderId)}/packages/${encodeURIComponent(pkg.id)}/finish`, {
                method: 'POST',
                body: JSON.stringify({}),
            });
            packageWasFinished = true;
            if (!hasExistingLabel) {
                await fetchJson(`/api/warehouse-orders/${encodeURIComponent(state.orderId)}/packages/${encodeURIComponent(pkg.id)}/gls-label`, {
                    method: 'POST',
                    body: JSON.stringify({}),
                });
            }
            await fetchJson(`/api/warehouse-orders/${encodeURIComponent(state.orderId)}/packages/${encodeURIComponent(pkg.id)}/print-label`, {
                method: 'POST',
            });
            await loadOrder();
            showMessage(
                hasExistingLabel
                    ? 'Paczka ukończona, istniejąca etykieta GLS wysłana do druku.'
                    : 'Paczka ukończona, etykieta GLS wygenerowana i wysłana do druku.',
                'success',
            );
            closeBlockingModal();
            await showResultModal({
                success: true,
                title: 'Paczka gotowa',
                message: hasExistingLabel
                    ? 'Paczka została ukończona, a istniejąca etykieta GLS wysłana do druku.'
                    : 'Paczka została ukończona, GLS wygenerowany, a etykieta wysłana do druku.',
            });
        } catch (error) {
            closeBlockingModal();
            const labelMessage = packageLabelErrorMessage(error);
            if (packageWasFinished) {
                await loadOrder();
                showMessage(
                    `Paczka została oznaczona jako gotowa, ale etykieta nie została automatycznie przygotowana: ${labelMessage}`,
                    'error',
                );
                await showResultModal({
                    success: false,
                    title: 'Paczka gotowa bez etykiety',
                    message: `Paczka ${pkg.name} została oznaczona jako gotowa. Etykieta GLS nie zostanie automatycznie wygenerowana ani wysłana do druku. ${labelMessage}`,
                });
                return;
            }
            showMessage(labelMessage, 'error');
            await showResultModal({
                success: false,
                title: 'Nie udało się ukończyć paczki',
                message: labelMessage,
            });
        }
    }

    async function generateGlsLabel(pkg) {
        showDemoToast(
            'Demo: generowanie etykiety',
            'W pełnej wersji system wygeneruje tutaj etykietę GLS dla paczki.',
        );
        return;
        const closeBlockingModal = showBlockingModal({
            title: 'Trwa generowanie GLS',
            message: 'Łączymy się z GLS i przygotowujemy etykietę. To może chwilę potrwać.',
        });
        try {
            await fetchJson(`/api/warehouse-orders/${encodeURIComponent(state.orderId)}/packages/${encodeURIComponent(pkg.id)}/gls-label`, {
                method: 'POST',
                body: JSON.stringify({}),
            });
            await loadOrder();
            closeBlockingModal();
            await showResultModal({
                success: true,
                title: 'GLS wygenerowany',
                message: 'Etykieta GLS została przygotowana dla paczki.',
            });
        } catch (error) {
            closeBlockingModal();
            const message = packageLabelErrorMessage(error);
            showMessage(message, 'error');
            await showResultModal({
                success: false,
                title: 'Błąd GLS',
                message,
            });
        }
    }

    async function printPackageLabel(pkg) {
        showDemoToast(
            'Demo: drukowanie etykiety',
            'W pełnej wersji system wyśle tutaj etykietę paczki do drukarki.',
        );
        return;
        try {
            await fetchJson(`/api/warehouse-orders/${encodeURIComponent(state.orderId)}/packages/${encodeURIComponent(pkg.id)}/print-label`, {
                method: 'POST',
            });
            await loadOrder();
            await showResultModal({
                success: true,
                title: 'Wysłano do druku',
                message: 'Etykieta paczki trafiła do kolejki druku.',
            });
        } catch (error) {
            const message = packageLabelErrorMessage(error);
            showMessage(message, 'error');
            await showResultModal({
                success: false,
                title: 'Błąd druku',
                message,
            });
        }
    }

    async function editPackageWeight(pkg) {
        const currentWeight = pkg.manualWeightKg ?? pkg.weightKg ?? '';
        const value = window.AppDialogs?.prompt
            ? await window.AppDialogs.prompt('Podaj wagę paczki w kg.', currentWeight, {
                title: `Waga paczki ${pkg.name}`,
                confirmText: 'Zapisz',
                cancelText: 'Anuluj',
            })
            : window.prompt('Podaj wagę paczki w kg.', currentWeight);
        if (value === null) return;

        const normalizedValue = String(value).trim().replace(',', '.');
        if (!normalizedValue) {
            showMessage('Podaj wagę paczki.', 'error');
            return;
        }

        const weightKg = Number(normalizedValue);
        if (!Number.isFinite(weightKg) || weightKg < 0) {
            showMessage('Waga paczki musi być liczbą większą lub równą 0.', 'error');
            return;
        }

        const saved = await packageAction(`/api/warehouse-orders/${encodeURIComponent(state.orderId)}/packages/${encodeURIComponent(pkg.id)}`, {
            method: 'PATCH',
            body: JSON.stringify({ weightKg }),
        });
        if (saved) showMessage('Waga paczki zapisana.', 'success');
    }

    async function handlePackageActions(pkg) {
        const choice = await choosePackageAction(pkg);
        if (choice === 'finish') {
            await finishPackage(pkg);
            return;
        }
        if (choice === 'gls') {
            await generateGlsLabel(pkg);
            return;
        }
        if (choice === 'print') {
            await printPackageLabel(pkg);
            return;
        }
        if (choice === 'weight') {
            await editPackageWeight(pkg);
            return;
        }
        if (choice === 'delete') {
            if ((pkg.items || []).length) {
                await showResultModal({
                    success: false,
                    title: 'Nie można usunąć paczki',
                    message: 'Paczka ma przypisane produkty. Najpierw wyjmij wszystkie produkty z paczki.',
                });
                return;
            }
            const confirmed = await confirmDeletePackage(pkg);
            if (!confirmed) return;
            await packageAction(`/api/warehouse-orders/${encodeURIComponent(state.orderId)}/packages/${encodeURIComponent(pkg.id)}`, {
                method: 'DELETE',
            });
        }
    }

    function bindEvents() {
        elements.refreshBtn.addEventListener('click', loadOrder);
        elements.createPackageBtn.addEventListener('click', createPackage);
        elements.packagesList.addEventListener('click', (event) => {
            const button = event.target.closest('[data-select-package]');
            if (!button) return;
            state.selectedPackageId = button.dataset.selectPackage;
            render();
        });
        elements.packageDetails.addEventListener('click', (event) => {
            const pkg = selectedPackage();
            if (!pkg) return;
            const addButton = event.target.closest('[data-add-item]');
            if (addButton) {
                packageAction(`/api/warehouse-orders/${encodeURIComponent(state.orderId)}/packages/${encodeURIComponent(pkg.id)}/items`, {
                    method: 'POST',
                    body: JSON.stringify({ itemId: addButton.dataset.addItem }),
                });
                return;
            }
            const removeButton = event.target.closest('[data-remove-item]');
            if (removeButton) {
                packageAction(`/api/warehouse-orders/${encodeURIComponent(state.orderId)}/packages/${encodeURIComponent(pkg.id)}/items/${encodeURIComponent(removeButton.dataset.removeItem)}`, {
                    method: 'DELETE',
                });
                return;
            }
            const actionsButton = event.target.closest('[data-package-actions]');
            if (actionsButton) handlePackageActions(pkg);
        });
    }

    document.addEventListener('DOMContentLoaded', () => {
        cacheElements();
        bindEvents();
        loadOrder().catch((error) => showMessage(error.message, 'error'));
        refreshIcons();
    });
})();
