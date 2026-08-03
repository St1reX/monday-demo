(function () {
    const SERVER_URL = window.SERVER_URL || '';
    const DETAIL_URL = '/dzialy/magazyn/warehouse-order-detail.html';
    const VIEW_MODE_STORAGE_KEY = 'warehouseOrdersViewMode:v2';
    const NEW_COMPANY_VALUE = '__new_company__';

    const state = {
        orders: [],
        orderStatuses: [],
        contractors: [],
        importItems: [],
        productDefinitions: {},
        importFileName: '',
        importRows: [],
        importDataStartIndex: 0,
        importColumnCount: 0,
        importFirstRowAsHeader: true,
        importNeedsMapping: false,
        importColumnMapping: {},
        importValidationValid: null,
        manualItems: [],
        loadingOrders: false,
        viewMode: 'compact',
        searchQuery: '',
        filters: {
            status: '',
        },
        sort: {
            key: '',
            direction: 'asc',
        },
    };

    const elements = {};

    function getElement(id) {
        return document.getElementById(id);
    }

    function cacheElements() {
        [
            'ordersList',
            'ordersSearchInput',
            'openFilterBtn',
            'filterDialog',
            'closeFilterBtn',
            'filterStatusSelect',
            'applyFilterBtn',
            'resetFilterBtn',
            'refreshBtn',
            'openImportBtn',
            'importDialog',
            'closeImportBtn',
            'companySelect',
            'companyCustomField',
            'companyCustomInput',
            'companyStreetInput',
            'companyBuildingNumberInput',
            'companyPostalCodeInput',
            'companyCityInput',
            'companyCountryInput',
            'bulkOrderIntro',
            'smallOrderIntro',
            'smallOrderCheckbox',
            'dateToField',
            'dateToInput',
            'xlsxField',
            'orderNumberPreview',
            'xlsxInput',
            'firstRowHeaderField',
            'firstRowHeaderCheckbox',
            'manualItemsField',
            'manualItemsBody',
            'addManualItemBtn',
            'fileInfo',
            'columnMapper',
            'columnMapperGrid',
            'importPreview',
            'importMessage',
            'validateImportBtn',
            'createOrderBtn',
        ].forEach((id) => {
            elements[id] = getElement(id);
        });
        elements.viewModeButtons = Array.from(document.querySelectorAll('[data-view-mode]'));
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

    function normalizeCompanyName(value) {
        const normalized = String(value || '')
            .trim()
            .replace(/\s+/g, ' ');
        if (!normalized) return '';
        return normalized.charAt(0).toUpperCase() + normalized.slice(1);
    }

    function companyLookupKey(value) {
        return String(value || '')
            .trim()
            .replace(/\s+/g, ' ')
            .toLowerCase();
    }

    function findContractorByName(companyName) {
        const lookup = companyLookupKey(companyName);
        if (!lookup) return null;
        return (
            state.contractors.find((contractor) => companyLookupKey(contractor.name) === lookup) ||
            null
        );
    }

    function isNewCompanyMode() {
        return elements.companySelect?.value === NEW_COMPANY_VALUE;
    }

    function selectedCompanyName() {
        return isNewCompanyMode()
            ? normalizeCompanyName(elements.companyCustomInput?.value)
            : elements.companySelect?.value || '';
    }

    function getNewContractorData() {
        if (!isNewCompanyMode()) return null;

        const contractor = {
            name: normalizeCompanyName(elements.companyCustomInput?.value),
            street: String(elements.companyStreetInput?.value || '').trim(),
            buildingNumber: String(elements.companyBuildingNumberInput?.value || '').trim(),
            city: String(elements.companyCityInput?.value || '').trim(),
            postalCode: String(elements.companyPostalCodeInput?.value || '').trim(),
            country: String(elements.companyCountryInput?.value || 'PL')
                .trim()
                .toUpperCase(),
        };

        if (!contractor.name) {
            throw new Error('Podaj nazwę nowej firmy.');
        }

        if (!contractor.street) {
            throw new Error('Podaj ulicę nowej firmy.');
        }

        if (!contractor.buildingNumber) {
            throw new Error('Podaj numer budynku nowej firmy.');
        }

        if (!contractor.city) {
            throw new Error('Podaj miejscowość nowej firmy.');
        }

        if (!/^\d{2}-\d{3}$/.test(contractor.postalCode)) {
            throw new Error('Kod pocztowy musi mieć format 00-000.');
        }

        if (contractor.country !== 'PL') {
            throw new Error('Kod państwa musi mieć wartość PL.');
        }

        return contractor;
    }

    function isSmallOrderMode() {
        return Boolean(elements.smallOrderCheckbox?.checked);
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

    function formatShortDate(value) {
        if (!value) return '-';
        const date = new Date(value);
        if (Number.isNaN(date.getTime())) return '-';
        return date.toLocaleDateString('pl-PL', {
            day: 'numeric',
            month: 'short',
        });
    }

    function readSavedViewMode() {
        try {
            return localStorage.getItem(VIEW_MODE_STORAGE_KEY) === 'normal' ? 'normal' : 'compact';
        } catch (error) {
            return 'compact';
        }
    }

    function saveViewMode(mode) {
        try {
            localStorage.setItem(VIEW_MODE_STORAGE_KEY, mode);
        } catch (error) {
            // localStorage can be unavailable in private or restricted contexts.
        }
    }

    function setViewMode(mode, shouldRender = true) {
        state.viewMode = mode === 'compact' ? 'compact' : 'normal';
        elements.viewModeButtons?.forEach((button) => {
            const active = button.dataset.viewMode === state.viewMode;
            button.classList.toggle('active', active);
            button.setAttribute('aria-pressed', active ? 'true' : 'false');
        });
        saveViewMode(state.viewMode);
        if (shouldRender) renderOrdersList();
    }

    function departmentShortcut(slug) {
        return window.AppDepartments?.resolve?.(slug)?.shortcut || '';
    }

    function departmentOrderUrl(department) {
        if (!department?.department || !department?.orderNumber) return '';
        const params = new URLSearchParams({ tab: department.orderNumber });
        const shortcut = departmentShortcut(department.department);
        if (shortcut) params.set('dept', shortcut);
        return `/dzialy/${encodeURIComponent(department.department)}/order.html?${params.toString()}`;
    }

    function percent(done, total) {
        if (!total) return 0;
        return Math.max(0, Math.min(100, Math.round((done / total) * 100)));
    }

    function statusMeta(code) {
        return state.orderStatuses.find((entry) => entry.code === code) || null;
    }

    function statusLabel(code) {
        return statusMeta(code)?.label || statusMeta(code)?.name || code || '-';
    }

    function statusColor(code) {
        return statusMeta(code)?.color || '#607086';
    }

    function statusPill(code) {
        return `
            <span class="status-pill" style="background:${escapeHtml(statusColor(code))}">
                ${escapeHtml(statusLabel(code))}
            </span>
        `;
    }

    function compactStatusPill(code) {
        return `
            <span class="status-pill compact-status-pill" style="background:${escapeHtml(statusColor(code))}">
                ${escapeHtml(statusLabel(code))}
            </span>
        `;
    }

    function orderSearchText(order) {
        return [
            order?.orderNumber,
            order?.company,
            order?.status,
            statusLabel(order?.status),
            formatDate(order?.createdAt),
            formatDate(order?.dateTo),
        ]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
    }

    function orderProgress(order) {
        const counts = order?.counts || {};
        const total = counts.totalQuantity || 0;
        const ready = counts.readyQuantity ?? counts.collectedQuantity ?? 0;
        return {
            total,
            ready,
            percent: percent(ready, total),
        };
    }

    function warehouseSegmentProgress(order, isSplitIntoDepartments) {
        const progress = orderProgress(order);
        if (!isSplitIntoDepartments) return progress;

        const counts = order?.counts || {};
        const warehouseQuantity = counts.collectedQuantity ?? counts.collectedCount ?? 0;
        return {
            total: warehouseQuantity,
            ready: warehouseQuantity,
            percent: 100,
        };
    }

    function orderPallets(order) {
        const pallets = order?.palletProgress || {};
        return {
            ready: pallets.ready || 0,
            total: pallets.total || 0,
            percent: percent(pallets.ready || 0, pallets.total || 0),
        };
    }

    function isSmallOrder(order) {
        return (
            String(order?.orderType || '').toUpperCase() === 'SMALL' || Boolean(order?.isSmallOrder)
        );
    }

    function orderTypeLabel(order) {
        return isSmallOrder(order) ? 'Małe' : 'Normalne';
    }

    function orderLogisticsProgress(order) {
        if (isSmallOrder(order)) {
            const packages = order?.packageProgress || {};
            return {
                icon: 'package',
                label: 'Paczki',
                ready: packages.ready || 0,
                total: packages.total || 0,
                percent: percent(packages.ready || 0, packages.total || 0),
            };
        }
        const pallets = orderPallets(order);
        return {
            icon: 'boxes',
            label: 'Palety gotowe',
            ready: pallets.ready,
            total: pallets.total,
            percent: pallets.percent,
        };
    }

    function departmentProgressColor(department, index) {
        if (department?.isReadyForWarehouse || department?.isComplete) return '#0d8751';
        const key = String(department?.department || department?.departmentName || '')
            .trim()
            .toLowerCase();
        const colorsByDepartment = {
            blotniki: '#ef2d15',
            błotniki: '#ef2d15',
            progi: '#f59e0b',
            ss: '#8b5a2b',
            opaski: '#6366f1',
            magazyn: '#0f6f8c',
        };
        const fallbackColors = ['#ef2d15', '#f59e0b', '#8b5cf6', '#6366f1', '#22c55e', '#64748b'];
        return colorsByDepartment[key] || fallbackColors[index % fallbackColors.length];
    }

    function compactDepartmentProgressItems(order) {
        const departments = Array.isArray(order?.departmentProgress)
            ? order.departmentProgress
            : [];
        const isSplitIntoDepartments = departments.length > 0;
        const progress = warehouseSegmentProgress(order, isSplitIntoDepartments);
        const items = departments.map((department, index) => {
            const ready = department.completedQuantity || 0;
            const total = department.totalQuantity || 0;
            const isComplete = Boolean(department.isReadyForWarehouse);
            return {
                label: department.departmentName || department.department || '-',
                ready,
                total,
                color: departmentProgressColor(department, index),
                isComplete,
                needsReadyApproval: total > 0 && ready >= total && !isComplete,
                href: departmentOrderUrl(department),
            };
        });

        if (progress.total || progress.ready || isSplitIntoDepartments) {
            items.push({
                label: 'Magazyn',
                ready: progress.ready,
                total: progress.total,
                color:
                    isSplitIntoDepartments || progress.ready >= progress.total
                        ? '#0d8751'
                        : '#0f6f8c',
                isComplete: isSplitIntoDepartments || progress.ready >= progress.total,
                percent: progress.percent,
                href: `${DETAIL_URL}?id=${encodeURIComponent(order.id)}`,
                invertedPacking: Boolean(order.invertedPacking),
                noPalletsMode: Boolean(order.noPallets),
            });
        }

        return items.filter((item) => item.total || item.ready);
    }

    function orderSortValue(order, key) {
        const progress = orderProgress(order);
        const pallets = orderPallets(order);
        const values = {
            order: `${order?.company || ''} ${order?.orderNumber || ''}`.toLowerCase(),
            deadline: order?.dateTo ? new Date(order.dateTo).getTime() : Number.POSITIVE_INFINITY,
            status: statusLabel(order?.status).toLowerCase(),
            progress: progress.percent,
            pallets: pallets.percent,
        };
        return values[key] ?? '';
    }

    function sortedOrders(orders) {
        if (!state.sort.key) return orders;
        return [...orders].sort((left, right) => {
            const leftValue = orderSortValue(left, state.sort.key);
            const rightValue = orderSortValue(right, state.sort.key);
            const direction = state.sort.direction === 'desc' ? -1 : 1;
            if (typeof leftValue === 'number' && typeof rightValue === 'number') {
                return (leftValue - rightValue) * direction;
            }
            return (
                String(leftValue).localeCompare(String(rightValue), 'pl', { numeric: true }) *
                direction
            );
        });
    }

    function visibleOrders() {
        const query = state.searchQuery.trim().toLowerCase();
        const filtered = state.orders.filter((order) => {
            if (state.filters.status && order.status !== state.filters.status) return false;
            if (query && !orderSearchText(order).includes(query)) return false;
            return true;
        });
        return sortedOrders(filtered);
    }

    function sortIcon(key) {
        if (state.sort.key !== key) return icon('chevrons-up-down');
        return icon(state.sort.direction === 'asc' ? 'chevron-up' : 'chevron-down');
    }

    function compactSortHeader(key, label, leadingIcon = '') {
        return `
            <button class="warehouse-sort-button" type="button" data-sort-key="${escapeHtml(key)}">
                ${leadingIcon}
                <span>${escapeHtml(label)}</span>
                ${sortIcon(key)}
            </button>
        `;
    }

    function eventDepartmentName(data) {
        return data?.departmentName || data?.department || '-';
    }

    function departmentReadyBadge(department) {
        const ready = Boolean(department?.isReadyForWarehouse);
        return `
            <span class="warehouse-department-badge ${ready ? 'ready' : 'not-ready'}">
                ${ready ? 'Gotowe' : 'Niegotowe'}
            </span>
        `;
    }

    function companyInitials(order) {
        const source = order.company || order.orderNumber || 'MAG';
        return source
            .split(/[\s-]+/)
            .map((part) => part[0])
            .filter(Boolean)
            .join('')
            .slice(0, 3)
            .toUpperCase();
    }

    function isOtherCompany(companyName) {
        return (
            String(companyName || '')
                .trim()
                .toLowerCase() === 'inne'
        );
    }

    function companyPhoto(companyName) {
        if (isOtherCompany(companyName)) return '';
        const contractor = state.contractors.find((entry) => entry.name === companyName);
        return contractor?.photo
            ? `/assets/order-contractors/${encodeURIComponent(contractor.photo)}`
            : '';
    }

    function renderCompanyMark(order) {
        const photo = companyPhoto(order.company);
        if (photo) {
            return `
                <div class="company-mark has-logo">
                    <img src="${escapeHtml(photo)}" alt="${escapeHtml(order.company || 'Firma')}">
                </div>
            `;
        }
        return `<div class="company-mark">${escapeHtml(companyInitials(order))}</div>`;
    }

    function orderSlug(value) {
        return String(value || '')
            .trim()
            .replace(/[łŁ]/g, (match) => (match === 'Ł' ? 'L' : 'l'))
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .replace(/ł/g, 'l')
            .replace(/Ł/g, 'L')
            .replace(/[^a-zA-Z0-9]+/g, '-')
            .replace(/^-+|-+$/g, '')
            .toLowerCase();
    }

    function todayKey() {
        const date = new Date();
        return [
            date.getFullYear(),
            String(date.getMonth() + 1).padStart(2, '0'),
            String(date.getDate()).padStart(2, '0'),
        ].join('-');
    }

    function departmentIcon(slug) {
        const icons = {
            progi: 'car',
            blotniki: 'panel-top',
            ss: 'shield',
            opaski: 'circle',
        };
        return icons[slug] || 'box';
    }

    function renderOrderNumberPreview() {
        const company = selectedCompanyName();
        const slug = orderSlug(company);
        elements.orderNumberPreview.textContent = slug
            ? `${slug}-${todayKey()}-001`
            : 'Zostanie wygenerowana automatycznie.';
    }

    function updateCompanyMode() {
        const newCompanyMode = isNewCompanyMode();

        if (elements.companyCustomField) {
            elements.companyCustomField.hidden = !newCompanyMode;
        }

        [
            elements.companyCustomInput,
            elements.companyStreetInput,
            elements.companyBuildingNumberInput,
            elements.companyPostalCodeInput,
            elements.companyCityInput,
        ]
            .filter(Boolean)
            .forEach((input) => {
                input.required = newCompanyMode;
            });

        if (newCompanyMode) {
            if (elements.companyCountryInput) {
                elements.companyCountryInput.value = 'PL';
            }

            elements.companyCustomInput?.focus();
        }

        renderOrderNumberPreview();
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

    function setButtonLoading(button, isLoading) {
        if (!button) return;
        button.disabled = Boolean(isLoading);
        if (!isLoading) updateImportActions();
    }

    function normalizeHeader(value) {
        return String(value || '')
            .trim()
            .toLowerCase()
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .replace(/[^a-z0-9]+/g, '');
    }

    function findColumn(headers, aliases) {
        const normalizedAliases = aliases.map(normalizeHeader);
        return headers.findIndex((header) => normalizedAliases.includes(normalizeHeader(header)));
    }

    function columnLabel(index) {
        let number = index + 1;
        let label = '';
        while (number > 0) {
            const remainder = (number - 1) % 26;
            label = String.fromCharCode(65 + remainder) + label;
            number = Math.floor((number - 1) / 26);
        }
        return label;
    }

    function cellValue(row, index) {
        if (index < 0) return '';
        return String(row[index] ?? '').trim();
    }

    function isUsedRow(row) {
        return Array.isArray(row) && row.some((cell) => String(cell || '').trim());
    }

    function detectUsedColumnCount(rows, startIndex = 0) {
        const sampleRows = rows.slice(startIndex).filter(isUsedRow).slice(0, 5);
        const lastUsedIndex = sampleRows.reduce((maxIndex, row) => {
            for (let index = row.length - 1; index >= 0; index -= 1) {
                if (String(row[index] || '').trim()) return Math.max(maxIndex, index);
            }
            return maxIndex;
        }, -1);
        return Math.max(0, lastUsedIndex + 1);
    }

    function parseQuantity(value) {
        const quantity = Number.parseInt(String(value || '').replace(',', '.'), 10);
        return Number.isFinite(quantity) && quantity > 0 ? quantity : 0;
    }

    function shouldTreatFirstRowAsHeader() {
        return elements.firstRowHeaderCheckbox?.checked !== false;
    }

    function resetImportData() {
        state.importItems = [];
        state.productDefinitions = {};
        state.manualItems = [{ sku: '', quantity: '' }];
        state.importFileName = '';
        state.importRows = [];
        state.importDataStartIndex = 0;
        state.importColumnCount = 0;
        state.importFirstRowAsHeader = shouldTreatFirstRowAsHeader();
        state.importNeedsMapping = false;
        state.importColumnMapping = {};
        state.importValidationValid = null;
        renderColumnMapper();
        updateImportActions();
    }

    function detectImportColumns(headers) {
        return {
            sku: findColumn(headers, ['sku', 'kod', 'kod sku', 'numer bom', 'bom', 'indeks']),
            quantity: findColumn(headers, ['ilosc', 'ilość', 'sztuki', 'quantity', 'qty']),
            department: findColumn(headers, ['dzial', 'dział', 'department']),
            model: findColumn(headers, ['nazwa', 'model', 'name', 'produkt']),
        };
    }

    function hasRequiredImportColumns(columns) {
        return columns.sku >= 0 && columns.quantity >= 0;
    }

    function toAutoColumnMapping(columns) {
        return ['sku', 'quantity'].reduce((mapping, target) => {
            const index = columns[target];
            if (index >= 0) mapping[index] = target;
            return mapping;
        }, {});
    }

    function selectedMappingValues() {
        return Object.values(state.importColumnMapping).filter(Boolean);
    }

    function isColumnMappingComplete() {
        const values = selectedMappingValues();
        return values.includes('sku') && values.includes('quantity');
    }

    function renderColumnMapper() {
        if (!elements.columnMapper || !elements.columnMapperGrid) return;

        if (!state.importNeedsMapping) {
            elements.columnMapper.hidden = true;
            elements.columnMapperGrid.innerHTML = '';
            return;
        }

        const options = [
            { value: 'sku', label: 'SKU' },
            { value: 'quantity', label: 'Ilość' },
            { value: 'model', label: 'Nazwa' },
            { value: 'department', label: 'Dział' },
        ];
        const selected = state.importColumnMapping;
        const usedColumnCount = state.importColumnCount || 4;
        const allTargetsSelected = selectedMappingValues().length >= options.length;

        elements.columnMapper.hidden = false;
        elements.columnMapperGrid.innerHTML = Array.from(
            { length: usedColumnCount },
            (_, index) => index,
        )
            .map((index) => {
                const current = selected[index] || '';
                const disabled = !current && allTargetsSelected;
                return `
                    <label class="mapper-field">
                        <span>Kolumna ${columnLabel(index)}</span>
                        <select class="select column-map-select" data-column-index="${index}" ${disabled ? 'disabled' : ''}>
                            <option value="">Wybierz</option>
                            ${options
                                .filter((option) => {
                                    const taken = Object.entries(selected).some(
                                        ([columnIndex, value]) =>
                                            Number(columnIndex) !== index && value === option.value,
                                    );
                                    return !taken;
                                })
                                .map((option) => {
                                    return `
                                        <option value="${option.value}" ${current === option.value ? 'selected' : ''}>
                                            ${option.label}
                                        </option>
                                    `;
                                })
                                .join('')}
                        </select>
                    </label>
                `;
            })
            .join('');
    }

    function updateImportActions() {
        const hasItems = state.importItems.length > 0;
        const mappingReady =
            isSmallOrderMode() || !state.importNeedsMapping || isColumnMappingComplete();
        if (elements.validateImportBtn) {
            elements.validateImportBtn.disabled = !hasItems || !mappingReady;
        }
        if (elements.createOrderBtn) {
            elements.createOrderBtn.disabled =
                !hasItems || !mappingReady || state.importValidationValid !== true;
        }
    }

    function resetImportValidationState() {
        state.importValidationValid = null;
        updateImportActions();
    }

    function importFieldLabel(target) {
        const labels = {
            sku: 'SKU',
            quantity: 'Ilość',
            model: 'Nazwa',
            department: 'Dział',
        };
        return labels[target] || 'Pominięte';
    }

    function previewRows() {
        return state.importRows.slice(state.importDataStartIndex).filter(isUsedRow).slice(0, 5);
    }

    function renderMappingPreviewTable() {
        const columnCount =
            state.importColumnCount ||
            detectUsedColumnCount(state.importRows, state.importDataStartIndex);
        const rows = previewRows();
        if (!columnCount || !rows.length) return '';

        const mapping = state.importColumnMapping || {};
        const headerCells = Array.from({ length: columnCount }, (_, index) => {
            const label = importFieldLabel(mapping[index]);
            const className = mapping[index] ? 'mapped' : 'skipped';
            return `<th class="${className}">${escapeHtml(label)}</th>`;
        }).join('');

        const bodyRows = rows
            .map((row) => {
                const cells = Array.from({ length: columnCount }, (_, index) => {
                    return `<td>${escapeHtml(cellValue(row, index))}</td>`;
                }).join('');
                return `<tr>${cells}</tr>`;
            })
            .join('');

        return `
            <div class="import-preview-table-wrap">
                <table class="import-preview-table">
                    <thead><tr>${headerCells}</tr></thead>
                    <tbody>${bodyRows}</tbody>
                </table>
            </div>
        `;
    }

    function renderImportPreview() {
        if (isSmallOrderMode()) {
            const totalQuantity = state.importItems.reduce(
                (sum, item) => sum + (item.quantity || 0),
                0,
            );
            elements.importPreview.innerHTML = state.importItems.length
                ? `Pozycje: ${state.importItems.length}, sztuki: ${totalQuantity}.`
                : 'Wpisz SKU oraz ilość w tabeli pozycji.';
            updateImportActions();
            return;
        }

        if (!state.importItems.length) {
            const previewTable = renderMappingPreviewTable();
            elements.importPreview.innerHTML = previewTable
                ? `
                    <div>Ustaw mapowanie kolumn. Pierwszy wiersz tabeli pokazuje, do jakich pól trafią dane.</div>
                    ${previewTable}
                `
                : 'Wybierz plik XLSX z kolumnami SKU/BOM/Kod oraz ilość. Opcjonalnie dodaj kolumny dział i nazwa/model dla nowych produktów.';
            updateImportActions();
            return;
        }

        const definitionsCount = Object.keys(state.productDefinitions).length;
        const totalQuantity = state.importItems.reduce(
            (sum, item) => sum + (item.quantity || 0),
            0,
        );
        elements.importPreview.innerHTML = `
            <strong>${escapeHtml(state.importFileName)}</strong><br>
            Pozycje: ${state.importItems.length}, sztuki: ${totalQuantity}, definicje nowych produktów: ${definitionsCount}.
            ${renderMappingPreviewTable()}
        `;
        updateImportActions();
    }

    function syncManualImportItems() {
        state.importItems = state.manualItems
            .map((item, index) => ({
                sku: String(item.sku || '')
                    .trim()
                    .toUpperCase(),
                quantity: parseQuantity(item.quantity),
                sortOrder: index,
            }))
            .filter((item) => item.sku || item.quantity)
            .filter((item) => item.sku && item.quantity);
        state.productDefinitions = {};
        state.importFileName = 'Ręczne pozycje';
        resetImportValidationState();
        renderImportPreview();
    }

    function renderManualItems() {
        if (!elements.manualItemsBody) return;
        elements.manualItemsBody.innerHTML = state.manualItems
            .map(
                (item, index) => `
            <tr>
                <td>
                    <input class="manual-item-input" data-manual-field="sku" data-manual-index="${index}" value="${escapeHtml(item.sku)}" autocomplete="off" />
                </td>
                <td>
                    <input class="manual-item-input" data-manual-field="quantity" data-manual-index="${index}" value="${escapeHtml(item.quantity)}" inputmode="numeric" />
                </td>
                <td>
                    <button class="btn btn-icon-only manual-item-remove" type="button" data-remove-manual-item="${index}" title="Usuń pozycję">
                        ${icon('trash-2')}
                    </button>
                </td>
            </tr>
        `,
            )
            .join('');
        refreshIcons();
    }

    function addManualItem() {
        state.manualItems.push({ sku: '', quantity: '' });
        renderManualItems();
        syncManualImportItems();
    }

    function applyOrderTypeMode() {
        const small = isSmallOrderMode();
        if (elements.bulkOrderIntro) elements.bulkOrderIntro.hidden = small;
        if (elements.smallOrderIntro) elements.smallOrderIntro.hidden = !small;
        if (elements.dateToField) elements.dateToField.hidden = small;
        if (elements.xlsxField) elements.xlsxField.hidden = small;
        if (elements.firstRowHeaderField) elements.firstRowHeaderField.hidden = small;
        if (elements.manualItemsField) elements.manualItemsField.hidden = !small;
        if (small) {
            state.importNeedsMapping = false;
            if (!state.manualItems.length) state.manualItems = [{ sku: '', quantity: '' }];
            renderColumnMapper();
            renderManualItems();
            syncManualImportItems();
            return;
        }
        resetImportData();
        renderImportPreview();
    }

    function buildImportFromColumns(rows, startIndex, columns) {
        const items = [];
        const productDefinitions = {};

        rows.slice(startIndex).forEach((row, index) => {
            const sku = cellValue(row, columns.sku).toUpperCase();
            const quantity = parseQuantity(cellValue(row, columns.quantity));
            if (!sku && !quantity) return;
            if (!sku || !quantity) {
                throw new Error(`Niepełny wiersz XLSX: ${index + startIndex + 1}.`);
            }

            const item = { sku, quantity, sortOrder: items.length };
            const department = cellValue(row, columns.department).toLowerCase();
            const model = cellValue(row, columns.model);
            if (department) item.department = department;
            items.push(item);

            if (department || model) {
                productDefinitions[sku] = { department, model };
            }
        });

        if (!items.length) throw new Error('Plik XLSX nie zawiera pozycji zamówienia.');
        return { items, productDefinitions };
    }

    function parseImportRows(rows, mapping = null, dataStartIndex = null) {
        const headerIndex = rows.findIndex(
            (row) => Array.isArray(row) && row.some((cell) => String(cell || '').trim()),
        );
        if (headerIndex < 0) throw new Error('Plik XLSX jest pusty.');

        if (mapping) {
            if (mapping.sku === undefined || mapping.quantity === undefined) {
                throw new Error('W mapperze wybierz kolumnę SKU oraz ilość.');
            }

            return buildImportFromColumns(rows, dataStartIndex ?? headerIndex, {
                sku: Number(mapping.sku),
                quantity: Number(mapping.quantity),
                department: mapping.department === undefined ? -1 : Number(mapping.department),
                model: mapping.model === undefined ? -1 : Number(mapping.model),
            });
        }

        const headers = rows[headerIndex];
        const columns = detectImportColumns(headers);

        if (columns.sku < 0 || columns.quantity < 0) {
            throw new Error('Plik musi zawierać kolumny SKU/BOM/Kod oraz ilość.');
        }

        return buildImportFromColumns(rows, headerIndex + 1, {
            sku: columns.sku,
            quantity: columns.quantity,
            department: -1,
            model: -1,
        });
    }

    function analyzeImportRows(rows, firstRowAsHeader) {
        const headerIndex = rows.findIndex(isUsedRow);
        if (headerIndex < 0) throw new Error('Plik XLSX jest pusty.');

        const columns = firstRowAsHeader
            ? detectImportColumns(rows[headerIndex])
            : { sku: -1, quantity: -1, department: -1, model: -1 };
        const dataStartIndex = firstRowAsHeader ? headerIndex + 1 : headerIndex;
        const columnCount = detectUsedColumnCount(rows, headerIndex);
        const needsMapping = !firstRowAsHeader || !hasRequiredImportColumns(columns);

        if (needsMapping) {
            return {
                needsMapping: true,
                rows,
                dataStartIndex,
                columnCount,
                columnMapping: toAutoColumnMapping(columns),
                items: [],
                productDefinitions: {},
            };
        }

        return {
            needsMapping: false,
            rows,
            dataStartIndex,
            columnCount,
            columnMapping: toAutoColumnMapping(columns),
            ...parseImportRows(rows),
        };
    }

    function currentManualMapping() {
        const mapping = {};
        Object.entries(state.importColumnMapping).forEach(([columnIndex, target]) => {
            if (target) mapping[target] = Number(columnIndex);
        });
        return mapping;
    }

    function rebuildImportFromMapping() {
        state.importItems = [];
        state.productDefinitions = {};
        state.importValidationValid = null;

        if (!isColumnMappingComplete()) {
            renderImportPreview();
            setImportMessage('Wybierz w mapperze kolumnę SKU oraz ilość.', 'error');
            return;
        }

        try {
            const result = parseImportRows(
                state.importRows,
                currentManualMapping(),
                state.importDataStartIndex,
            );
            state.importItems = result.items;
            state.productDefinitions = result.productDefinitions;
            clearImportMessage();
            renderImportPreview();
            setImportMessage(
                'Mapowanie kolumn gotowe. Możesz sprawdzić zamówienie albo je utworzyć.',
                'success',
            );
        } catch (error) {
            renderImportPreview();
            setImportMessage(escapeHtml(error.message), 'error');
        }
    }

    function areAllProductsResolved(result) {
        return (
            Boolean(result?.valid) &&
            !result.missingProducts?.length &&
            !result.ambiguousProducts?.length &&
            !result.invalidItems?.length &&
            !result.creatableProducts?.length
        );
    }

    function readXlsxFile(file) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = (event) => {
                try {
                    if (!window.XLSX) throw new Error('Brak biblioteki XLSX.');
                    const workbook = window.XLSX.read(event.target.result, { type: 'array' });
                    const sheetName = workbook.SheetNames[0];
                    if (!sheetName) throw new Error('Plik XLSX nie zawiera arkuszy.');
                    const rows = window.XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], {
                        header: 1,
                        blankrows: false,
                        defval: '',
                    });
                    resolve(analyzeImportRows(rows, shouldTreatFirstRowAsHeader()));
                } catch (error) {
                    reject(error);
                }
            };
            reader.onerror = () => reject(new Error('Nie udało się odczytać pliku XLSX.'));
            reader.readAsArrayBuffer(file);
        });
    }

    async function applyImportReadResult(result, fileName) {
        state.importItems = result.items;
        state.productDefinitions = result.productDefinitions;
        state.importFileName = fileName;
        state.importRows = result.rows || [];
        state.importDataStartIndex = result.dataStartIndex || 0;
        state.importColumnCount =
            result.columnCount ||
            detectUsedColumnCount(state.importRows, state.importDataStartIndex);
        state.importFirstRowAsHeader = shouldTreatFirstRowAsHeader();
        state.importNeedsMapping = Boolean(result.needsMapping);
        state.importColumnMapping = result.columnMapping || {};
        state.importValidationValid = null;

        if (!state.importNeedsMapping) {
            const validationResult = await fetchJson('/api/warehouse-orders/validate-items', {
                method: 'POST',
                body: JSON.stringify({
                    items: state.importItems,
                    productDefinitions: state.productDefinitions,
                }),
            });

            state.importNeedsMapping = !areAllProductsResolved(validationResult);
        }
    }

    async function handleXlsxChange(event) {
        const file = event.target.files?.[0];
        resetImportData();
        clearImportMessage();
        if (!file) {
            renderImportPreview();
            return;
        }

        try {
            const result = await readXlsxFile(file);
            await applyImportReadResult(result, file.name);
            elements.fileInfo.textContent = file.name;
            renderColumnMapper();
            renderImportPreview();
            setImportMessage(
                state.importNeedsMapping
                    ? '<strong>Mapper jest wymagany.</strong><ul><li>Sprawdź, czy kolumny SKU, Ilość, Nazwa i Dział są przypisane poprawnie.</li><li>Mapper pokazuje się, gdy brakuje nagłówków albo produkt nie jest jednoznacznie rozpoznany w bazie.</li></ul>'
                    : 'Plik XLSX wczytany. Kliknij Sprawdź, aby odblokować utworzenie zamówienia.',
                state.importNeedsMapping ? 'error' : 'success',
            );
        } catch (error) {
            elements.xlsxInput.value = '';
            elements.fileInfo.textContent = '';
            renderColumnMapper();
            renderImportPreview();
            setImportMessage(escapeHtml(error.message), 'error');
        }
    }

    async function handleFirstRowModeChange() {
        state.importFirstRowAsHeader = shouldTreatFirstRowAsHeader();
        clearImportMessage();

        if (!state.importRows.length) {
            resetImportValidationState();
            renderImportPreview();
            return;
        }

        try {
            const result = analyzeImportRows(state.importRows, state.importFirstRowAsHeader);
            await applyImportReadResult(result, state.importFileName);
            renderColumnMapper();
            renderImportPreview();
            setImportMessage(
                state.importNeedsMapping
                    ? '<strong>Mapper jest wymagany.</strong><ul><li>Sprawdź, czy kolumny SKU, Ilość, Nazwa i Dział są przypisane poprawnie.</li><li>Gdy pierwszy wiersz jest danymi, importer nie zgaduje nagłówków i wymaga ręcznego mapowania.</li></ul>'
                    : 'Tryb pierwszego wiersza zmieniony. Kliknij Sprawdź, aby odblokować utworzenie zamówienia.',
                state.importNeedsMapping ? 'error' : 'success',
            );
        } catch (error) {
            state.importItems = [];
            state.productDefinitions = {};
            state.importNeedsMapping = true;
            state.importColumnMapping = {};
            state.importValidationValid = null;
            renderColumnMapper();
            renderImportPreview();
            setImportMessage(escapeHtml(error.message), 'error');
        }
    }

    function renderStatusFilter() {
        if (!elements.filterStatusSelect) return;
        const currentValue = state.filters.status || elements.filterStatusSelect.value;
        elements.filterStatusSelect.innerHTML = ['<option value="">Wszystkie statusy</option>']
            .concat(
                state.orderStatuses.map(
                    (status) =>
                        `<option value="${escapeHtml(status.code)}">${escapeHtml(status.label || status.name)}</option>`,
                ),
            )
            .join('');
        elements.filterStatusSelect.value = currentValue;
    }

    function renderDepartmentProgress(order) {
        const departments = Array.isArray(order.departmentProgress) ? order.departmentProgress : [];
        if (!departments.length) {
            return '<div class="warehouse-tile-empty">Brak zamówień działowych.</div>';
        }

        return `
            <div class="warehouse-tile-departments">
                ${departments
                    .map(
                        (department) => `
                    <div class="warehouse-department-link" role="link" tabindex="0" data-href="${escapeHtml(departmentOrderUrl(department))}">
                        <div class="warehouse-department-icon">${icon(departmentIcon(department.department))}</div>
                        <div class="warehouse-department-body">
                            <div class="warehouse-department-heading">
                                <div class="warehouse-department-name">${escapeHtml(department.departmentName || department.department || '-')}</div>
                                ${departmentReadyBadge(department)}
                            </div>
                            <div class="warehouse-department-count">
                                ${escapeHtml(department.completedQuantity || 0)}/${escapeHtml(department.totalQuantity || 0)}
                            </div>
                            <div class="warehouse-department-progress">
                                <div style="width:${percent(department.completedQuantity || 0, department.totalQuantity || 0)}%"></div>
                            </div>
                        </div>
                        ${icon('chevron-right')}
                    </div>
                `,
                    )
                    .join('')}
            </div>
        `;
    }

    function renderOrderCard(order) {
        const logistics = orderLogisticsProgress(order);
        const detailHref = `${DETAIL_URL}?id=${encodeURIComponent(order.id)}`;
        const progress = orderProgress(order);

        return `
            <article class="warehouse-tile ${isSmallOrder(order) ? 'small-order' : ''}">
                ${order.noPallets ? '<div class="warehouse-no-pallets-badge">Bez palet</div>' : ''}
                <div class="warehouse-no-pallets-badge">${escapeHtml(orderTypeLabel(order))}</div>
                <div class="warehouse-tile-main" role="link" tabindex="0" data-href="${detailHref}">
                    ${renderCompanyMark(order)}
                    <div class="warehouse-tile-content">
                        <div class="warehouse-tile-heading">
                            <h3 class="warehouse-tile-title">${escapeHtml(order.orderNumber)}</h3>
                            <div class="warehouse-tile-meta">
                                <div class="warehouse-tile-date">
                                    ${icon('calendar-days')}
                                    <span>Zamówiono: ${formatDate(order.createdAt)}</span>
                                </div>
                                <div class="warehouse-tile-deadline ${order.dateTo ? 'has-deadline' : ''}">
                                    ${icon('timer')}
                                    <span>Termin: ${formatDate(order.dateTo)}</span>
                                </div>
                            </div>
                        </div>
                        <div class="warehouse-tile-summary">
                            <div class="warehouse-tile-status">
                                <div class="warehouse-tile-label">Aktualny status</div>
                                ${statusPill(order.status)}
                            </div>
                            <div class="warehouse-tile-metric">
                                <div class="metric-icon">${icon(logistics.icon)}</div>
                                <div class="warehouse-tile-metric-body">
                                    <div class="warehouse-tile-label">${escapeHtml(logistics.label)}</div>
                                    <div class="warehouse-tile-metric-value">${escapeHtml(logistics.ready)} / ${escapeHtml(logistics.total)}</div>
                                    <div class="warehouse-tile-progress">
                                        <div style="width:${logistics.percent}%"></div>
                                    </div>
                                </div>
                            </div>
                            <div class="warehouse-tile-metric">
                                <div class="metric-icon">${icon('package')}</div>
                                <div class="warehouse-tile-metric-body">
                                    <div class="warehouse-tile-label">Produkty gotowe</div>
                                    <div class="warehouse-tile-metric-value">
                                        ${escapeHtml(progress.ready)}/${escapeHtml(progress.total)}
                                        <span class="percent-pill">${progress.percent}%</span>
                                    </div>
                                    <div class="warehouse-tile-progress">
                                        <div style="width:${progress.percent}%"></div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                    ${icon('chevron-right')}
                </div>
                <h4 class="warehouse-tile-section-title">Postęp działów</h4>
                ${isSmallOrder(order) ? '' : renderDepartmentProgress(order)}
            </article>
        `;
    }

    function renderCompactOrderRow(order) {
        const detailHref = `${DETAIL_URL}?id=${encodeURIComponent(order.id)}`;
        const progress = orderProgress(order);
        const logistics = orderLogisticsProgress(order);
        const progressColor = statusColor(order.status);
        const departmentItems = compactDepartmentProgressItems(order);

        return `
            <tr class="warehouse-compact-row" role="link" tabindex="0" data-href="${detailHref}">
                <td class="warehouse-compact-check">
                    <input type="checkbox" aria-label="Zaznacz zamówienie ${escapeHtml(order.orderNumber)}" data-row-checkbox>
                </td>
                <td>
                    <div class="warehouse-compact-element">
                        ${renderCompanyMark(order)}
                        <div class="warehouse-compact-name-wrap">
                            <div class="warehouse-compact-name" title="${escapeHtml(order.company || order.orderNumber)}">${escapeHtml(order.company || order.orderNumber || '-')}</div>
                            <div class="warehouse-compact-subname">${escapeHtml(orderTypeLabel(order))} • ${escapeHtml(formatDate(order.createdAt))}</div>
                        </div>
                    </div>
                </td>
                <td class="warehouse-compact-date">
                    ${icon('calendar-days')}
                    <span>${escapeHtml(formatShortDate(order.dateTo))}</span>
                </td>
                <td class="warehouse-compact-status">${compactStatusPill(order.status)}</td>
                <td class="warehouse-compact-progress">
                    <div class="warehouse-progress-line">
                        <div class="warehouse-progress-track">
                            <div style="width:${progress.percent}%; background:${escapeHtml(progressColor)}"></div>
                        </div>
                        <strong>${progress.percent}%</strong>
                    </div>
                    <div class="warehouse-progress-caption">Produkty ${escapeHtml(progress.ready)} / ${escapeHtml(progress.total)}</div>
                    ${isSmallOrder(order) ? '' : renderCompactDepartmentProgress(departmentItems)}
                </td>
                <td class="warehouse-compact-pallets" style="color:${escapeHtml(progressColor)}">
                    ${icon(logistics.icon)}
                    <strong>${escapeHtml(logistics.ready)} / ${escapeHtml(logistics.total)}</strong>
                </td>
                <td class="warehouse-compact-open">${icon('chevron-right')}</td>
            </tr>
        `;
    }

    function renderCompactDepartmentProgress(items) {
        if (!items.length) return '';

        return `
            <div class="warehouse-progress-departments" style="--department-count:${items.length}">
                <div class="warehouse-progress-segments">
                    ${items
                        .map((item) => {
                            const itemPercent =
                                item.percent ?? percent(item.ready || 0, item.total || 0);
                            const hrefAttrs = item.href
                                ? ` role="link" tabindex="0" data-href="${escapeHtml(item.href)}"`
                                : '';
                            const classes = [
                                item.invertedPacking ? 'has-reverse-icon' : '',
                                item.noPalletsMode ? 'has-no-pallets-icon' : '',
                                item.needsReadyApproval ? 'needs-ready-approval' : '',
                            ]
                                .filter(Boolean)
                                .join(' ');
                            return `
                        <span
                            class="${escapeHtml(classes)}"
                            title="${escapeHtml(item.label)} ${escapeHtml(item.ready)} / ${escapeHtml(item.total)}"
                            ${hrefAttrs}
                        >
                            ${
                                item.invertedPacking || item.noPalletsMode
                                    ? `
                                <em class="warehouse-progress-segment-icons">
                                    ${item.invertedPacking ? `<b class="reverse-mode" title="Tryb odwróconego zbierania">${icon('rotate-ccw-square')}</b>` : ''}
                                    ${item.noPalletsMode ? `<b class="no-pallets-mode" title="Zbieranie bez palet">${icon('package-x')}</b>` : ''}
                                </em>
                            `
                                    : ''
                            }
                            <i style="width:${itemPercent}%; background:${escapeHtml(item.color)}; ${item.ready ? 'min-width:5px' : ''}"></i>
                        </span>
                    `;
                        })
                        .join('')}
                </div>
                <div class="warehouse-progress-department-list">
                    ${items
                        .map(
                            (item) => `
                        <span
                            class="warehouse-progress-department ${item.isComplete ? 'is-complete' : ''} ${item.needsReadyApproval ? 'needs-ready-approval' : ''}"
                            ${item.href ? `role="link" tabindex="0" data-href="${escapeHtml(item.href)}"` : ''}
                        >
                            <i style="background:${escapeHtml(item.color)}"></i>
                            <span>${escapeHtml(item.label)}</span>
                            <strong>${escapeHtml(item.ready)} / ${escapeHtml(item.total)}</strong>
                        </span>
                    `,
                        )
                        .join('')}
                </div>
            </div>
        `;
    }

    function renderCompactAddRow() {
        return `
            <tr class="warehouse-compact-add-row" role="button" tabindex="0" data-open-import>
                <td class="warehouse-compact-check">${icon('plus')}</td>
                <td colspan="6">Dodaj zamówienie</td>
            </tr>
        `;
    }

    function renderEmptyCompactRow() {
        return `
            <tr>
                <td colspan="7" class="warehouse-compact-empty">Brak zamówień pasujących do filtrów.</td>
            </tr>
        `;
    }

    function renderCompactSummary(orders) {
        const palletReady = orders.reduce((sum, order) => sum + orderPallets(order).ready, 0);
        const palletTotal = orders.reduce((sum, order) => sum + orderPallets(order).total, 0);
        const smallCount = orders.filter(isSmallOrder).length;
        const bulkCount = orders.length - smallCount;

        return `
            <div class="warehouse-compact-summary">
                <div class="warehouse-status-legend">
                    <span class="warehouse-legend-title">Legenda statusów:</span>
                    ${state.orderStatuses
                        .map(
                            (status) => `
                        <span class="warehouse-legend-item">
                            <span style="background:${escapeHtml(status.color || '#607086')}"></span>
                            ${escapeHtml(status.label || status.name || status.code)}
                        </span>
                    `,
                        )
                        .join('')}
                </div>
                <strong>${escapeHtml(orders.length)} zamówień</strong>
                <strong>${escapeHtml(bulkCount)} normalnych / ${escapeHtml(smallCount)} małych</strong>
                <strong class="warehouse-summary-pallets">${icon('boxes')} ${escapeHtml(palletReady)} / ${escapeHtml(palletTotal)} palet gotowych</strong>
            </div>
        `;
    }

    function renderCompactOrdersTable(orders) {
        return `
            <div class="warehouse-compact-shell">
                <div class="warehouse-compact-table-wrap">
                    <table class="warehouse-compact-table">
                        <thead>
                            <tr>
                                <th class="warehouse-compact-check">
                                    <input type="checkbox" aria-label="Zaznacz wszystkie zamówienia" data-row-checkbox>
                                </th>
                                <th>${compactSortHeader('order', 'Kontrahent / Zamówienie')}</th>
                                <th>${compactSortHeader('deadline', 'Termin')}</th>
                                <th>${compactSortHeader('status', 'Status')}</th>
                                <th>${compactSortHeader('progress', 'Postęp')}</th>
                                <th>${compactSortHeader('pallets', 'Typ / logistyka')}</th>
                                <th></th>
                            </tr>
                        </thead>
                        <tbody>
                            ${orders.length ? orders.map(renderCompactOrderRow).join('') : renderEmptyCompactRow()}
                            ${renderCompactAddRow()}
                        </tbody>
                    </table>
                </div>
                ${renderCompactSummary(orders)}
            </div>
        `;
    }

    function renderOrdersGrid(orders) {
        if (!orders.length) {
            return '<div class="empty-state">Brak zamówień pasujących do filtrów.</div>';
        }

        return orders.map(renderOrderCard).join('');
    }

    function renderOrdersList() {
        const orders = visibleOrders();
        elements.ordersList.classList.toggle('orders-grid', state.viewMode === 'normal');
        elements.ordersList.classList.toggle('orders-compact', state.viewMode === 'compact');

        if (state.loadingOrders) {
            elements.ordersList.innerHTML = '<div class="loading-state">Ładowanie...</div>';
            return;
        }

        elements.ordersList.innerHTML =
            state.viewMode === 'compact'
                ? renderCompactOrdersTable(orders)
                : renderOrdersGrid(orders);
        bindCardLinks();
        bindCompactControls();
        refreshIcons();
    }

    function bindCardLinks() {
        elements.ordersList.querySelectorAll('[data-href]').forEach((element) => {
            const href = element.dataset.href;
            if (!href) return;
            const open = () => {
                window.location.href = window.AppNavigation?.withReturnUrl?.(href) || href;
            };
            element.addEventListener('click', (event) => {
                event.stopPropagation();
                open();
            });
            element.addEventListener('keydown', (event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    open();
                }
            });
        });
    }

    function bindCompactControls() {
        elements.ordersList.querySelectorAll('[data-sort-key]').forEach((button) => {
            button.addEventListener('click', (event) => {
                event.stopPropagation();
                const key = button.dataset.sortKey;
                if (state.sort.key === key) {
                    state.sort.direction = state.sort.direction === 'asc' ? 'desc' : 'asc';
                } else {
                    state.sort.key = key;
                    state.sort.direction = 'asc';
                }
                renderOrdersList();
            });
        });

        elements.ordersList.querySelectorAll('[data-row-checkbox]').forEach((checkbox) => {
            checkbox.addEventListener('click', (event) => {
                event.stopPropagation();
            });
        });

        elements.ordersList.querySelectorAll('[data-open-import]').forEach((row) => {
            const open = () => openImportDialog();
            row.addEventListener('click', open);
            row.addEventListener('keydown', (event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    open();
                }
            });
        });
    }

    async function loadStatuses() {
        const statuses = await fetchJson('/api/warehouse-orders/statuses');
        state.orderStatuses = Array.isArray(statuses) ? statuses : [];
        renderStatusFilter();
    }

    function renderContractorSelect() {
        const currentValue = elements.companySelect.value;
        elements.companySelect.innerHTML = [
            '<option value="">Wybierz firmę</option>',
            `<option value="${NEW_COMPANY_VALUE}">Dodaj nową firmę</option>`,
        ]
            .concat(
                state.contractors.map(
                    (contractor) =>
                        `<option value="${escapeHtml(contractor.name)}">${escapeHtml(contractor.name)}</option>`,
                ),
            )
            .join('');
        if (
            currentValue === NEW_COMPANY_VALUE ||
            state.contractors.some((contractor) => contractor.name === currentValue)
        ) {
            elements.companySelect.value = currentValue;
        }
        updateCompanyMode();
    }

    async function loadContractors() {
        const contractors = await fetchJson('/api/progi/contractors');
        state.contractors = Array.isArray(contractors)
            ? contractors.filter((contractor) => contractor?.name)
            : [];
        renderContractorSelect();
    }

    async function loadOrders() {
        state.loadingOrders = true;
        renderOrdersList();
        try {
            state.orders = await fetchJson('/api/warehouse-orders');
        } catch (error) {
            elements.ordersList.innerHTML = `<div class="empty-state">${escapeHtml(error.message)}</div>`;
            return;
        } finally {
            state.loadingOrders = false;
        }
        renderOrdersList();
    }

    function getImportPayload() {
        if (!state.importItems.length) {
            throw new Error(
                isSmallOrderMode()
                    ? 'Najpierw wpisz pozycje małego zamówienia.'
                    : 'Najpierw wybierz plik XLSX z pozycjami zamówienia.',
            );
        }

        const createCompanyIfMissing = isNewCompanyMode();
        const contractor = getNewContractorData();
        const company = contractor ? contractor.name : selectedCompanyName();

        if (!company) {
            throw new Error('Wybierz firmę dla zamówienia.');
        }

        if (createCompanyIfMissing && findContractorByName(company)) {
            throw new Error('Ta firma jest już na liście. Wybierz ją z listy firm.');
        }

        return {
            company,
            createCompanyIfMissing,
            contractor,
            orderType: isSmallOrderMode() ? 'SMALL' : 'BULK',
            dateTo: isSmallOrderMode() ? null : elements.dateToInput.value || null,
            items: state.importItems,
            productDefinitions: state.productDefinitions,
        };
    }

    function setImportMessage(message, type = '') {
        elements.importMessage.className = `message show ${type}`.trim();
        elements.importMessage.innerHTML = message;
    }

    function clearImportMessage() {
        elements.importMessage.className = 'message';
        elements.importMessage.textContent = '';
    }

    function showWarehouseSocketToast(data) {
        if (!window.AppToasts?.show) return;
        if (isOwnSocketEvent(data)) return;

        if (data?.type === 'warehouse_order_item_completed') {
            const itemName =
                data.item?.Model ||
                data.item?.model ||
                data.item?.SKU ||
                data.item?.sku ||
                'pozycję';
            const orderNumber = data.warehouseOrderNumber || data.warehouseOrderId || '-';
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
            const orderNumber = data.warehouseOrderNumber || data.warehouseOrderId || '-';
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
            const orderNumber = data.warehouseOrderNumber || data.warehouseOrderId || '-';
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
                message: `${data.palletName || 'Paleta'} z działu ${department} w zamówieniu ${data.orderName || data.orderId || '-'} ma status: ${statusLabelText}.`,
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
                message: `${data.palletName || 'Paleta'} została usunięta z działu ${department} w zamówieniu ${data.orderName || data.orderId || '-'}.`,
            });
            return;
        }

        if (data?.type === 'warehouse_pallet_created') {
            window.AppToasts.show({
                variant: 'info',
                title: 'Utworzono paletę magazynową',
                message: `${data.palletName || 'Paleta'} została dodana do zamówienia magazynowego ${data.warehouseOrderNumber || data.warehouseOrderId || '-'}.`,
            });
            return;
        }

        if (data?.type === 'warehouse_pallet_deleted') {
            window.AppToasts.show({
                variant: 'info',
                title: 'Usunięto paletę magazynową',
                message: `Paleta została usunięta z zamówienia magazynowego ${data.warehouseOrderNumber || data.warehouseOrderId || '-'}.`,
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

    function isOwnSocketEvent(data) {
        if (data?.type === 'warehouse_order_item_completed') return false;
        const clientId = window.appSocketClient?.getClientId?.();
        return Boolean(
            clientId && data?.sourceClientId && String(data.sourceClientId) === String(clientId),
        );
    }

    function formatSkuList(items) {
        return items.map((item) => `<strong>${escapeHtml(item.sku || '-')}</strong>`).join(', ');
    }

    function formatValidationResult(result) {
        if (result.valid) {
            const created = (result.creatableProducts || []).length;
            return `
                <strong>Sprawdzenie zakończone poprawnie.</strong>
                <ul>
                    <li>Rozpoznane pozycje: ${(result.resolvedItems || []).length}.</li>
                    <li>Nowe produkty do utworzenia: ${created}.</li>
                    <li>Możesz utworzyć zamówienie.</li>
                </ul>
            `;
        }

        const parts = [];
        if (result.missingProducts?.length) {
            parts.push(
                `Brak produktu w bazie: ${formatSkuList(result.missingProducts)}. Wskaż w mapperze kolumny Nazwa i Dział, a w pliku uzupełnij oba pola dla tego SKU.`,
            );
        }
        if (result.ambiguousProducts?.length) {
            parts.push(
                `Ten sam SKU pasuje do kilku działów: ${formatSkuList(result.ambiguousProducts)}. W mapperze wybierz kolumnę Dział i uzupełnij ją w pliku, np. slugiem, nazwą albo skrótem P/B/S/O.`,
            );
        }
        if (result.invalidItems?.length) {
            result.invalidItems.forEach((item) => {
                if (item.reason === 'MISSING_PRODUCT_DEFINITION') {
                    parts.push(
                        `SKU ${escapeHtml(item.sku || '-')} ma niepełne dane nowego produktu. Wymagane są Nazwa i Dział.`,
                    );
                    return;
                }
                if (item.reason === 'INVALID_DEPARTMENT') {
                    parts.push(
                        `Nie rozpoznano działu "${escapeHtml(item.department || '')}" dla SKU ${escapeHtml(item.sku || '-')}. Wpisz slug, pełną nazwę albo skrót działu, np. P dla progi.`,
                    );
                    return;
                }
                parts.push(escapeHtml(item.message || item.reason || 'Błąd importu'));
            });
        }
        if (!parts.length) {
            parts.push('Sprawdź mapowanie kolumn oraz dane w pliku XLSX.');
        }

        return `
            <strong>Nie można jeszcze utworzyć zamówienia.</strong>
            <ul>
                ${parts.map((part) => `<li>${part}</li>`).join('')}
            </ul>
        `;
    }

    async function validateImport() {
        clearImportMessage();
        setButtonLoading(elements.validateImportBtn, true);
        try {
            const result = await fetchJson('/api/warehouse-orders/validate-items', {
                method: 'POST',
                body: JSON.stringify(getImportPayload()),
            });
            state.importValidationValid = Boolean(result.valid);
            setImportMessage(formatValidationResult(result), result.valid ? 'success' : 'error');
        } catch (error) {
            state.importValidationValid = false;
            setImportMessage(escapeHtml(error.message), 'error');
        } finally {
            setButtonLoading(elements.validateImportBtn, false);
            updateImportActions();
        }
    }

    async function createOrder() {
        clearImportMessage();
        if (state.importValidationValid !== true) {
            setImportMessage(
                'Najpierw sprawdź plik. Zamówienie można utworzyć dopiero po poprawnej walidacji.',
                'error',
            );
            updateImportActions();
            return;
        }
        setButtonLoading(elements.createOrderBtn, true);
        try {
            const order = await fetchJson('/api/warehouse-orders', {
                method: 'POST',
                body: JSON.stringify(getImportPayload()),
            });
            const params = new URLSearchParams({
                id: order.id,
                promptReadyForCollection: '1',
            });
            window.location.href = `${DETAIL_URL}?${params.toString()}`;
        } catch (error) {
            state.importValidationValid = false;
            const details = error.details ? `<br>${escapeHtml(JSON.stringify(error.details))}` : '';
            setImportMessage(`${escapeHtml(error.message)}${details}`, 'error');
        } finally {
            setButtonLoading(elements.createOrderBtn, false);
            updateImportActions();
        }
    }

    function openImportDialog() {
        clearImportMessage();
        if (elements.smallOrderCheckbox) elements.smallOrderCheckbox.checked = false;
        if (elements.firstRowHeaderCheckbox) elements.firstRowHeaderCheckbox.checked = true;
        resetImportData();
        if (elements.xlsxInput) elements.xlsxInput.value = '';
        if (elements.fileInfo) elements.fileInfo.textContent = '';
        if (elements.dateToInput) elements.dateToInput.value = '';
        if (elements.companyCustomInput) elements.companyCustomInput.value = '';
        if (elements.companyStreetInput) {
            elements.companyStreetInput.value = '';
        }

        if (elements.companyBuildingNumberInput) {
            elements.companyBuildingNumberInput.value = '';
        }

        if (elements.companyPostalCodeInput) {
            elements.companyPostalCodeInput.value = '';
        }

        if (elements.companyCityInput) {
            elements.companyCityInput.value = '';
        }

        if (elements.companyCountryInput) {
            elements.companyCountryInput.value = 'PL';
        }
        updateCompanyMode();
        applyOrderTypeMode();
        renderImportPreview();
        elements.importDialog.classList.add('show');
        elements.companySelect.focus();
    }

    function closeImportDialog() {
        elements.importDialog.classList.remove('show');
    }

    function openFilterDialog() {
        if (elements.filterStatusSelect) {
            elements.filterStatusSelect.value = state.filters.status;
        }
        elements.filterDialog.classList.add('show');
        elements.filterStatusSelect?.focus();
    }

    function closeFilterDialog() {
        elements.filterDialog.classList.remove('show');
    }

    function applyFilters() {
        state.filters.status = elements.filterStatusSelect?.value || '';
        closeFilterDialog();
        renderOrdersList();
    }

    function resetFilters() {
        state.filters.status = '';
        if (elements.filterStatusSelect) elements.filterStatusSelect.value = '';
        renderOrdersList();
    }

    function bindEvents() {
        elements.refreshBtn.addEventListener('click', loadOrders);
        elements.ordersSearchInput?.addEventListener('input', (event) => {
            state.searchQuery = event.target.value || '';
            renderOrdersList();
        });
        elements.openFilterBtn?.addEventListener('click', openFilterDialog);
        elements.closeFilterBtn?.addEventListener('click', closeFilterDialog);
        elements.applyFilterBtn?.addEventListener('click', applyFilters);
        elements.resetFilterBtn?.addEventListener('click', resetFilters);
        elements.viewModeButtons?.forEach((button) => {
            button.addEventListener('click', () => setViewMode(button.dataset.viewMode));
        });
        elements.openImportBtn.addEventListener('click', openImportDialog);
        elements.closeImportBtn.addEventListener('click', closeImportDialog);
        elements.companySelect.addEventListener('change', () => {
            updateCompanyMode();
            resetImportValidationState();
        });
        elements.companyCustomInput?.addEventListener('input', () => {
            renderOrderNumberPreview();
            resetImportValidationState();
        });
        elements.companyCustomInput?.addEventListener('blur', () => {
            elements.companyCustomInput.value = normalizeCompanyName(
                elements.companyCustomInput.value,
            );
            renderOrderNumberPreview();
        });
        [
            elements.companyStreetInput,
            elements.companyBuildingNumberInput,
            elements.companyCityInput,
        ].forEach((input) => {
            input?.addEventListener('input', resetImportValidationState);
        });

        elements.companyPostalCodeInput?.addEventListener('input', () => {
            const digits = elements.companyPostalCodeInput.value.replace(/\D/g, '').slice(0, 5);

            elements.companyPostalCodeInput.value =
                digits.length > 2 ? `${digits.slice(0, 2)}-${digits.slice(2)}` : digits;

            resetImportValidationState();
        });
        elements.smallOrderCheckbox?.addEventListener('change', () => {
            clearImportMessage();
            applyOrderTypeMode();
        });
        elements.dateToInput.addEventListener('change', resetImportValidationState);
        elements.xlsxInput.addEventListener('change', handleXlsxChange);
        elements.firstRowHeaderCheckbox?.addEventListener('change', handleFirstRowModeChange);
        elements.addManualItemBtn?.addEventListener('click', addManualItem);
        elements.manualItemsBody?.addEventListener('input', (event) => {
            const input = event.target.closest('[data-manual-field]');
            if (!input) return;
            const index = Number(input.dataset.manualIndex);
            const field = input.dataset.manualField;
            if (!state.manualItems[index]) return;
            state.manualItems[index][field] = input.value;
            syncManualImportItems();
        });
        elements.manualItemsBody?.addEventListener('click', (event) => {
            const button = event.target.closest('[data-remove-manual-item]');
            if (!button) return;
            const index = Number(button.dataset.removeManualItem);
            state.manualItems.splice(index, 1);
            if (!state.manualItems.length) state.manualItems.push({ sku: '', quantity: '' });
            renderManualItems();
            syncManualImportItems();
        });
        elements.columnMapperGrid.addEventListener('change', (event) => {
            if (!event.target.matches('.column-map-select')) return;
            const columnIndex = Number(event.target.dataset.columnIndex);
            const value = event.target.value;
            if (value) {
                Object.entries(state.importColumnMapping).forEach(([key, selectedValue]) => {
                    if (Number(key) !== columnIndex && selectedValue === value) {
                        delete state.importColumnMapping[key];
                    }
                });
                state.importColumnMapping[columnIndex] = value;
            } else {
                delete state.importColumnMapping[columnIndex];
            }
            renderColumnMapper();
            rebuildImportFromMapping();
        });
        elements.validateImportBtn.addEventListener('click', validateImport);
        elements.createOrderBtn.addEventListener('click', createOrder);
        elements.importDialog.addEventListener('click', (event) => {
            if (event.target === elements.importDialog) closeImportDialog();
        });
        elements.filterDialog?.addEventListener('click', (event) => {
            if (event.target === elements.filterDialog) closeFilterDialog();
        });
        document.addEventListener('keydown', (event) => {
            if (event.key === 'Escape' && elements.importDialog.classList.contains('show'))
                closeImportDialog();
            if (event.key === 'Escape' && elements.filterDialog?.classList.contains('show'))
                closeFilterDialog();
        });
    }

    function handleOrdersSocketUpdate(data) {
        if (data?.type === 'order_data_changed' && data.field === 'Paleta') {
            showWarehouseSocketToast(data);
            loadOrders();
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
                'warehouse_order_item_completed',
                'warehouse_order_item_production_reopened',
                'warehouse_order_item_added_from_department',
            ].includes(data?.type)
        )
            return;
        showWarehouseSocketToast(data);
        loadOrders();
    }

    function initWarehouseSocket() {
        if (!window.appSocketClient?.getSocket) return;

        window.appSocketClient
            .getSocket()
            .then((socket) => {
                socket.emit('page_presence', {
                    page: 'warehouse-menu',
                    tab: 'all',
                    clientId: window.appSocketClient?.getClientId?.() || null,
                });
                socket.on('orders_update', handleOrdersSocketUpdate);
            })
            .catch((error) => {
                console.error('Warehouse socket error:', error);
            });
    }

    async function init() {
        cacheElements();
        setViewMode(readSavedViewMode(), false);
        bindEvents();
        initWarehouseSocket();
        refreshIcons();
        try {
            await loadStatuses();
            await loadContractors();
            await loadOrders();
        } catch (error) {
            elements.ordersList.innerHTML = `<div class="empty-state">${escapeHtml(error.message)}</div>`;
        }
    }

    document.addEventListener('DOMContentLoaded', init);
})();
