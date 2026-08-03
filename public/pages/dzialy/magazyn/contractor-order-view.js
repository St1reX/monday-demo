(function () {
    const params = new URLSearchParams(window.location.search);
    const token = params.get('token') || params.get('uuid') || params.get('publicToken') || '';

    const elements = {
        loadingState: document.getElementById('loadingState'),
        errorState: document.getElementById('errorState'),
        errorMessage: document.getElementById('errorMessage'),
        orderView: document.getElementById('orderView'),
        orderTitle: document.getElementById('orderTitle'),
        statusLabel: document.getElementById('statusLabel'),
        companyLabel: document.getElementById('companyLabel'),
        dateLabel: document.getElementById('dateLabel'),
        readyProducts: document.getElementById('readyProducts'),
        readyProgress: document.getElementById('readyProgress'),
        palletCountMetric: document.getElementById('palletCountMetric'),
        palletCount: document.getElementById('palletCount'),
        readyPalletCountMetric: document.getElementById('readyPalletCountMetric'),
        readyPalletCount: document.getElementById('readyPalletCount'),
        totalWeightMetric: document.getElementById('totalWeightMetric'),
        totalWeight: document.getElementById('totalWeight'),
        orderDetailsGrid: document.getElementById('orderDetailsGrid'),
        itemsList: document.getElementById('itemsList'),
        itemsSubtitle: document.querySelector('#itemsList')?.closest('.section')?.querySelector('.section-subtitle'),
        palletsSection: document.getElementById('palletsSection'),
        palletsList: document.getElementById('palletsList'),
    };

    function escapeHtml(value) {
        return String(value ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    }

    function formatDate(value) {
        if (!value) return 'Termin nieustalony';
        const date = new Date(value);
        if (Number.isNaN(date.getTime())) return 'Termin nieustalony';
        return date.toLocaleDateString('pl-PL', {
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
        });
    }

    function formatWeight(value) {
        const weight = Number(value || 0);
        if (!Number.isFinite(weight) || weight <= 0) return '0 kg';
        return `${weight.toLocaleString('pl-PL', {
            maximumFractionDigits: weight >= 100 ? 0 : 1,
        })} kg`;
    }

    function percent(done, total) {
        if (!total) return 0;
        return Math.max(0, Math.min(100, Math.round((done / total) * 100)));
    }

    function containerCopy(order) {
        const smallOrder = Boolean(order?.isSmallOrder);
        return {
            singular: smallOrder ? 'Paczka' : 'Paleta',
            plural: smallOrder ? 'Paczki' : 'Palety',
            noContainer: smallOrder ? 'Bez paczki' : 'Bez palety',
            empty: smallOrder ? 'Brak paczek przypisanych do zamówienia.' : 'Brak palet przypisanych do zamówienia.',
            inProgress: smallOrder ? 'W trakcie pakowania' : 'W trakcie kompletowania',
            typeFallback: smallOrder ? 'Etykieta GLS nieutworzona' : 'Typ nieuzupełniony',
            icon: smallOrder ? 'package' : 'boxes',
        };
    }

    function containerLabel(name, copy) {
        return name ? `${copy.singular} ${name}` : copy.noContainer;
    }

    function setState(state, message) {
        elements.loadingState.classList.toggle('hidden', state !== 'loading');
        elements.errorState.classList.toggle('hidden', state !== 'error');
        elements.orderView.classList.toggle('hidden', state !== 'ready');
        if (message) elements.errorMessage.textContent = message;
    }

    async function fetchOrder() {
        if (!token) {
            throw new Error('Brakuje tokenu podglądu w linku.');
        }
        const response = await fetch(`/api/public/warehouse-orders/${encodeURIComponent(token)}`, {
            headers: { Accept: 'application/json' },
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) {
            throw new Error(payload.error || 'Nie udało się pobrać zamówienia.');
        }
        return payload;
    }

    function renderItems(items, { showPallets = true, copy = containerCopy() } = {}) {
        if (!items.length) {
            elements.itemsList.innerHTML = '<div class="state-box"><p>Brak pozycji w zamówieniu.</p></div>';
            return;
        }

        const sortedItems = [...items].sort((left, right) => {
            const leftReady = left.readiness === 'ready' ? 0 : 1;
            const rightReady = right.readiness === 'ready' ? 0 : 1;
            if (leftReady !== rightReady) return leftReady - rightReady;
            return String(left.sku || '').localeCompare(String(right.sku || ''), 'pl');
        });

        elements.itemsList.innerHTML = sortedItems.map((item) => `
            <article class="item-row ${item.readiness === 'ready' ? 'item-ready' : 'item-production'} ${showPallets ? '' : 'item-no-pallets'}">
                <div class="item-main">
                    <div class="item-title">
                        <span class="pill ${item.readiness === 'ready' ? 'ready' : 'production'}">
                            ${escapeHtml(item.readinessLabel)}
                        </span>
                        <span>${escapeHtml(item.sku || '-')}</span>
                    </div>
                    <div class="item-meta">
                        <span>${escapeHtml(item.model || 'Model nieuzupełniony')}</span>
                    </div>
                </div>
                ${showPallets ? `<div class="item-pallet ${item.palletName ? '' : 'empty'}">
                    <i data-lucide="${item.palletName ? copy.icon : 'package-x'}" class="icon"></i>
                    <span>${escapeHtml(containerLabel(item.palletName, copy))}</span>
                </div>` : ''}
                <div class="quantity">
                    <strong>${escapeHtml(item.quantity || 0)}</strong>
                    <span>szt.</span>
                </div>
            </article>
        `).join('');
    }

    function renderPallets(pallets, copy = containerCopy()) {
        if (!pallets.length) {
            elements.palletsList.innerHTML = `<div class="state-box"><p>${escapeHtml(copy.empty)}</p></div>`;
            return;
        }

        const sortedPallets = [...pallets].sort((left, right) => {
            const leftReady = left.readiness === 'ready' || left.ready ? 0 : 1;
            const rightReady = right.readiness === 'ready' || right.ready ? 0 : 1;
            if (leftReady !== rightReady) return leftReady - rightReady;
            return String(left.name || '').localeCompare(String(right.name || ''), 'pl');
        });

        elements.palletsList.innerHTML = sortedPallets.map((pallet) => `
            <article class="pallet ${pallet.ready ? 'pallet-ready' : 'pallet-production'}">
                <div class="pallet-head">
                    <div class="pallet-title">
                        <i data-lucide="${escapeHtml(copy.icon)}" class="icon"></i>
                        <div>
                            <strong>${escapeHtml(pallet.name || '-')}</strong>
                            <span>${escapeHtml(pallet.type || pallet.glsParcelNumber || copy.typeFallback)}</span>
                        </div>
                    </div>
                    <span class="pill ${pallet.ready ? 'ready' : 'production'}">
                        ${escapeHtml(pallet.readinessLabel || (pallet.ready ? 'Gotowe' : 'W produkcji'))}
                    </span>
                </div>
                <div class="pallet-ready-date">
                    ${escapeHtml(pallet.ready ? `Gotowa: ${formatDate(pallet.finishedAt)}` : copy.inProgress)}
                </div>
                <div class="pallet-stats">
                    <div>
                        <span>Sztuki</span>
                        <strong>${escapeHtml(pallet.summary?.quantity || 0)}</strong>
                    </div>
                    <div>
                        <span>Pozycje</span>
                        <strong>${escapeHtml(pallet.summary?.itemCount || 0)}</strong>
                    </div>
                    <div>
                        <span>Waga</span>
                        <strong>${formatWeight(pallet.summary?.totalWeightKg)}</strong>
                    </div>
                </div>
            </article>
        `).join('');
    }

    function renderOrder(order) {
        const counts = order.counts || {};
        const summary = order.summary || {};
        const readyQuantity = counts.readyQuantity || 0;
        const totalQuantity = counts.totalQuantity || 0;
        const progress = percent(readyQuantity, totalQuantity);
        const noPallets = Boolean(order.noPallets);
        const smallOrder = Boolean(order.isSmallOrder);
        const copy = containerCopy(order);
        const containers = smallOrder
            ? (Array.isArray(order.packages) ? order.packages : [])
            : (Array.isArray(order.pallets) ? order.pallets : []);

        elements.orderTitle.textContent = order.orderNumber || 'Zamówienie magazynowe';
        elements.statusLabel.textContent = order.readinessLabel || 'W produkcji';
        elements.statusLabel.classList.toggle('ready', order.readiness === 'ready');
        elements.statusLabel.classList.toggle('production', order.readiness !== 'ready');
        elements.companyLabel.textContent = order.company || 'Kontrahent';
        elements.dateLabel.textContent = formatDate(order.dateTo);
        elements.readyProducts.textContent = `${readyQuantity} / ${totalQuantity}`;
        elements.readyProgress.style.width = `${progress}%`;
        elements.palletCountMetric.classList.toggle('hidden', noPallets);
        elements.readyPalletCountMetric.classList.toggle('hidden', noPallets);
        elements.totalWeightMetric.classList.toggle('hidden', noPallets);
        elements.palletsSection.classList.toggle('hidden', noPallets);
        elements.readyProducts.closest('.metrics')?.classList.toggle('no-pallets', noPallets);
        elements.orderDetailsGrid.classList.toggle('no-pallets', noPallets);
        if (!noPallets) {
            elements.palletCount.textContent = summary.palletCount || 0;
            elements.readyPalletCount.textContent = `${summary.readyPalletCount || 0} / ${summary.palletCount || 0}`;
            elements.totalWeight.textContent = formatWeight(summary.totalWeightKg);
            elements.palletCountMetric.querySelector('.metric-label').textContent = copy.plural;
            elements.readyPalletCountMetric.querySelector('.metric-label').textContent = `${copy.plural} gotowe`;
            if (elements.itemsSubtitle) {
                elements.itemsSubtitle.textContent = smallOrder
                    ? 'Statusy produkcji i przypisanie do paczek.'
                    : 'Statusy produkcji i przypisanie do palet.';
            }
            elements.palletsSection.querySelector('h2').textContent = smallOrder ? 'Paczki i waga' : 'Palety i waga';
            elements.palletsSection.querySelector('.section-subtitle').textContent = smallOrder
                ? 'Podział zamówienia na paczki i ich status.'
                : 'Podział zamówienia na palety i ich status.';
        }

        renderItems(Array.isArray(order.items) ? order.items : [], { showPallets: !noPallets, copy });
        if (!noPallets) renderPallets(containers, copy);
        if (window.lucide) window.lucide.createIcons();
    }

    async function init() {
        setState('loading');
        try {
            const order = await fetchOrder();
            renderOrder(order);
            setState('ready');
        } catch (error) {
            setState('error', error.message);
        }
    }

    document.addEventListener('DOMContentLoaded', init);
})();
