// Admin Management Panel JavaScript
(function () {
    const SERVER_URL = window.CONFIG.API_URL;
    let currentUser = null;
    let projectsSocket = null;
    let productAssigneeUsers = null;
    let availableProductDepartments = [{ id: 'progi', name: 'Progi' }];

    function hasModuleAccess(user, moduleSlug, requiredLevel = 'read') {
        const ranks = { read: 1, write: 2, manage: 3 };
        const requiredRank = ranks[requiredLevel] || ranks.read;
        return (user?.access?.modules || []).some(
            (access) =>
                access.moduleSlug === moduleSlug &&
                (ranks[access.accessLevel] || 0) >= requiredRank,
        );
    }

    function hasDepartmentAccess(user, departmentSlug) {
        if (user?.department === 'all') return true;
        return (user?.access?.departments || []).some(
            (access) => access.departmentSlug === departmentSlug,
        );
    }

    // Initialize the admin panel
    document.addEventListener('DOMContentLoaded', function () {
        initializeAuth();
        initializeNavigation();
        initializeModals();
        initializeProductFilePreviews();
        loadInitialData();
    });

    // Simplified initialization without authentication
    async function initializeAuth() {
        try {
            const response = await fetch('/api/auth/me');
            const data = await response.json();
            if (data.user) {
                currentUser = {
                    nickname: data.user.username,
                    department: data.user.department,
                    access: data.user.access,
                };
                updateUserInfo();
            } else {
                console.warn('Admin: Not authenticated');
            }
        } catch (e) {
            console.error('Admin: Auth check failed', e);
        }
    }

    function updateUserInfo() {
        // Handle tab visibility
        const laserTab = document.querySelector('.nav-tab[data-tab="laser"]');
        if (laserTab) {
            // Show only for users with laser access.
            if (
                currentUser &&
                (hasModuleAccess(currentUser, 'laser') || hasDepartmentAccess(currentUser, 'laser'))
            ) {
                laserTab.style.display = 'flex';
            } else {
                laserTab.style.display = 'none';
            }
        }
    }

    // Navigation
    function initializeNavigation() {
        const navTabs = document.querySelectorAll('.nav-tab');

        navTabs.forEach((tab) => {
            tab.addEventListener('click', function () {
                const tabName = this.dataset.tab;

                // Update active tab
                navTabs.forEach((t) => t.classList.remove('active'));
                this.classList.add('active');

                // Show corresponding content
                const tabContents = document.querySelectorAll('.tab-content');
                tabContents.forEach((content) => content.classList.remove('active'));

                const activeContent = document.getElementById(`${tabName}-tab`);
                if (activeContent) {
                    activeContent.classList.add('active');
                }

                // Load tab data
                loadTabData(tabName);
            });
        });

        window.addEventListener('focus', () => {
            const activeTab = document.querySelector('.nav-tab.active');
            if (
                activeTab &&
                activeTab.dataset.tab === 'announcements' &&
                typeof loadAnnouncements === 'function'
            ) {
                loadAnnouncements();
            }
        });

        // No logout needed
    }

    // Logout function removed - no authentication needed

    // Load initial data
    async function loadInitialData() {
        // Load departments for filters
        await loadDepartmentsForFilters();

        // Initialize Socket.io for Projects API
        initializeProjectsSocket();

        // Load initial products tab
        loadTabData('products');
    }

    // Load data for specific tab
    async function loadTabData(tabName) {
        switch (tabName) {
            case 'products':
                await loadProducts();
                break;
            case 'production':
                await loadProductionOrders();
                break;
            case 'statistics':
                await loadStatistics();
                break;
            case 'reports':
                await loadReports();
                break;
            case 'nicknames':
                await loadNicknames();
                break;
            case 'braki-api':
                await loadBrakiApiData();
                break;
            case 'print-jobs':
                await loadPrintJobsData();
                break;
            case 'department-chat':
                await loadDepartmentChatData();
                break;
            case 'laser':
                await loadLaserOrders();
                break;
            case 'announcements':
                if (typeof loadAnnouncements === 'function') {
                    await loadAnnouncements();
                }
                break;
        }
    }

    // PRODUCTS MANAGEMENT
    let currentDepartment = 'progi';

    let productsData = [];
    let productsPage = 1;
    let productsTotalPages = 1;
    let productsTotal = 0;
    const PRODUCTS_PER_PAGE = 20;
    let currentProductionDepartment = 'progi';
    let currentOrderType = 'hurt';
    let currentOrdersList = [];
    let allAggregatedOrders = []; // Global storage for all aggregated orders
    let productCache = {};

    function normalizeProductCatalogResponse(data) {
        const products = Array.isArray(data) ? data : data.products || [];
        return products.map(
            (product) =>
                product.details || {
                    SKU: product.id || '',
                    Model: product.name || '',
                    Waga: product.weight || 0,
                },
        );
    }

    async function loadProducts() {
        const list = document.getElementById('productsList');
        if (!list) return;

        list.innerHTML = '<div class="loading">Ładowanie produktów...</div>';

        try {
            const searchInput = document.getElementById('productSearch');
            const params = new URLSearchParams({
                dept: currentDepartment,
                page: String(productsPage),
                limit: String(PRODUCTS_PER_PAGE),
            });
            const searchTerm = searchInput ? searchInput.value.trim() : '';
            if (searchTerm) params.set('q', searchTerm);

            const response = await fetch(`${SERVER_URL}/api/products?${params.toString()}`);

            if (!response.ok) throw new Error('Failed to load products');

            const result = await response.json();
            productsData = result.products || [];
            productsTotal = result.total || productsData.length;
            productsTotalPages = Math.max(result.totalPages || 1, 1);
            productsPage = Math.min(result.page || productsPage, productsTotalPages);
            renderProducts(productsData);
            renderProductsPagination();
        } catch (error) {
            console.error('Error loading products:', error);
            list.innerHTML = '<div class="error">Błąd podczas ładowania produktów</div>';
            renderProductsPagination();
            showNotification('Błąd podczas ładowania produktów', 'error');
        }
    }

    // PRODUCTION MANAGEMENT
    async function loadProductionOrders() {
        // Initialize production department selector
        const departmentSelect = document.getElementById('productionDepartment');
        if (departmentSelect) {
            departmentSelect.value = currentProductionDepartment;
            departmentSelect.addEventListener('change', (e) => {
                currentProductionDepartment = e.target.value;
                loadCurrentOrderType();
            });
        }

        // Initialize order type tabs
        const orderTypeTabs = document.querySelectorAll('.order-type-tab');
        orderTypeTabs.forEach((tab) => {
            tab.addEventListener('click', function () {
                orderTypeTabs.forEach((t) => t.classList.remove('active'));
                this.classList.add('active');
                currentOrderType = this.dataset.type;

                // Show/hide order sections
                const sections = document.querySelectorAll('.orders-section');
                sections.forEach((section) => section.classList.remove('active'));
                document
                    .getElementById(`${currentOrderType}-orders-section`)
                    .classList.add('active');
                loadCurrentOrderType();
            });
        });

        // Load initial data
        await preloadProductData(currentProductionDepartment);
        loadCurrentOrderType();
    }

    async function preloadProductData(department) {
        if (productCache[department]) return; // Already loaded

        try {
            const params = new URLSearchParams({ dept: department });
            const response = await fetch(`${SERVER_URL}/api/products?${params.toString()}`);
            if (response.ok) {
                productCache[department] = normalizeProductCatalogResponse(await response.json());
                console.log(
                    `Loaded product data for ${department}: ${productCache[department].length} items`,
                );
            }
        } catch (e) {
            console.error(`Error loading product data for ${department}:`, e);
        }
    }

    async function loadCurrentOrderType() {
        const listId = currentOrderType === 'hurt' ? 'hurtOrdersList' : 'brakiOrdersList';
        const list = document.getElementById(listId);
        if (!list) return;

        list.innerHTML = '<div class="loading">Ładowanie zamówień...</div>';

        try {
            let endpoint;
            if (currentOrderType === 'hurt') {
                endpoint = '/api/warehouse-orders';
            } else {
                const params = new URLSearchParams({
                    dept: currentProductionDepartment,
                    _t: String(Date.now()),
                });
                endpoint = `/api/braki-orders?${params.toString()}`;
            }

            const response = await fetch(`${SERVER_URL}${endpoint}`);
            if (!response.ok) throw new Error('Failed to load orders');

            let orders = await response.json();
            currentOrdersList = orders || [];

            if (currentOrderType === 'hurt') {
                renderWarehouseMasterOrders(orders, list);
            } else {
                renderOrders(orders, currentOrderType, list);
            }
        } catch (error) {
            console.error('Error loading orders:', error);
            list.innerHTML = '<div class="error">Błąd podczas ładowania zamówień</div>';
            showNotification('Błąd podczas ładowania zamówień', 'error');
        }
    }

    // ===== HURT ORDER STATISTICS =====

    async function loadHurtOrderSubItems(orderId) {
        try {
            const response = await fetch(
                `${SERVER_URL}/orders?tab=${encodeURIComponent(orderId)}&department=${encodeURIComponent(currentProductionDepartment)}`,
            );
            if (!response.ok) return [];
            const data = await response.json();
            return Array.isArray(data) ? data : [];
        } catch (e) {
            console.error('Error loading sub-items for', orderId, e);
            return [];
        }
    }

    function warehouseDepartmentProgress(order) {
        return Array.isArray(order?.departmentProgress) ? order.departmentProgress : [];
    }

    function warehouseOrderBelongsToDepartment(order, department) {
        if (!department || department === 'all') return true;
        const progress = warehouseDepartmentProgress(order);
        if (!progress.length) return true;
        return progress.some((item) => item.department === department);
    }

    function warehouseProgressPct(order) {
        const counts = order?.counts || {};
        const total = Number(counts.totalQuantity || counts.itemCount || 0);
        const ready = Number(counts.readyQuantity || counts.readyCount || 0);
        return total > 0 ? Math.round((ready / total) * 100) : 0;
    }

    function enrichWarehouseMasterOrder(order) {
        const counts = order?.counts || {};
        const totalQty = Number(counts.totalQuantity || 0);
        const readyQty = Number(counts.readyQuantity || 0);
        return {
            ...order,
            _type: 'warehouse-master',
            _warehouseOrderId: order.id,
            _warehouseOrderNumber: order.orderNumber,
            _warehouseOrderCompany: order.company,
            _itemCount: Number(counts.itemCount || 0),
            _totalQty: totalQty,
            _completedQty: readyQty,
            _remainingQty: Math.max(0, totalQty - readyQty),
            _progressPct: warehouseProgressPct(order),
            _items: [],
        };
    }

    function renderDepartmentProgressSegments(progress) {
        const segments = Array.isArray(progress) ? progress : [];
        if (!segments.length) {
            return '<div class="info-item"><span>Brak segmentow dzialowych</span></div>';
        }
        return `
            <div style="display: grid; gap: 0.55rem; margin-top: 0.75rem;">
                ${segments
                    .map((department) => {
                        const total = Number(department.totalQuantity || department.total || 0);
                        const done = Number(
                            department.completedQuantity || department.completed || 0,
                        );
                        const pct = total > 0 ? Math.round((done / total) * 100) : 0;
                        const color = department.isReadyForWarehouse
                            ? '#10b981'
                            : pct >= 50
                              ? '#3b82f6'
                              : '#f59e0b';
                        return `
                            <div>
                                <div style="display:flex; justify-content:space-between; gap:0.75rem; font-size:0.78rem; color:#475569;">
                                    <span>${escapeHtml(department.departmentName || department.department || '-')}</span>
                                    <strong style="color:${color};">${pct}%</strong>
                                </div>
                                <div style="background:#e2e8f0; border-radius:6px; height:7px; overflow:hidden;">
                                    <div style="background:${color}; width:${pct}%; height:100%;"></div>
                                </div>
                            </div>
                        `;
                    })
                    .join('')}
            </div>
        `;
    }

    function renderWarehouseMasterOrders(orders, container) {
        const statsPanel = document.getElementById('hurtStatsPanel');
        const masters = (Array.isArray(orders) ? orders : [])
            .filter((order) =>
                warehouseOrderBelongsToDepartment(order, currentProductionDepartment),
            )
            .map(enrichWarehouseMasterOrder);

        currentOrdersList = masters;

        if (!masters.length) {
            if (statsPanel) statsPanel.style.display = 'none';
            container.innerHTML = `
            <div class="empty-state">
                <h3>Brak zamowien magazynowych</h3>
                <p>Ten dzial nie ma obecnie masterow z magazynu.</p>
            </div>`;
            return;
        }

        if (statsPanel) statsPanel.style.display = 'block';
        generateHurtStats(masters);

        container.innerHTML = masters
            .map((order) => {
                const pct = order._progressPct;
                const progressColor = pct >= 100 ? '#10b981' : pct >= 50 ? '#3b82f6' : '#f59e0b';
                const dateTo = order.dateTo
                    ? new Date(order.dateTo).toLocaleDateString('pl-PL')
                    : null;
                return `
            <div class="order-card modern-card" onclick="event.stopPropagation(); viewOrderDetails('${order.id}', 'hurt')">
                <div class="card-status-strip ${order.archivedAt ? 'archived' : 'active'}"></div>
                <div class="card-content">
                    <div class="card-header">
                        <div style="display: flex; justify-content: space-between; align-items: start; gap: 1rem;">
                            <div>
                                <span class="order-id">#${escapeHtml(order.orderNumber || order.id)}</span>
                                <h3 class="card-title" title="${escapeHtml(order.company || order.orderNumber || '')}">${escapeHtml(order.company || order.orderNumber || 'Zamowienie magazynowe')}</h3>
                            </div>
                            <span class="status-badge ${order.archivedAt ? 'archived' : 'active'}">${escapeHtml(order.statusLabel || order.status || '-')}</span>
                        </div>
                    </div>
                    <div class="card-body">
                        <div class="info-item highlight">
                            <span><strong>Pozycje:</strong> ${order._itemCount} | <strong>Lacznie szt.:</strong> ${order._totalQty}</span>
                        </div>
                        <div class="info-item">
                            <span><strong>Gotowe na produkcji:</strong> ${order._completedQty} szt. | <strong>Pozostale:</strong> ${order._remainingQty} szt.</span>
                        </div>
                        ${dateTo ? `<div class="info-item"><span><strong>Termin:</strong> ${dateTo}</span></div>` : ''}
                        <div style="margin-top: 0.5rem;">
                            <div style="display: flex; justify-content: space-between; font-size: 0.8rem; margin-bottom: 4px; color: #475569;">
                                <span>Postep produkcji</span>
                                <span style="font-weight: 600; color: ${progressColor};">${pct}%</span>
                            </div>
                            <div style="background: #e2e8f0; border-radius: 6px; height: 8px; overflow: hidden;">
                                <div style="background: ${progressColor}; height: 100%; width: ${pct}%; border-radius: 6px; transition: width 0.5s ease;"></div>
                            </div>
                        </div>
                        ${renderDepartmentProgressSegments(order.departmentProgress)}
                    </div>
                    <div class="card-actions">
                        <button class="action-btn btn-details" onclick="viewOrderDetails('${order.id}', 'hurt')" title="Szczegoly">
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>
                        </button>
                    </div>
                </div>
            </div>`;
            })
            .join('');
    }

    async function renderHurtOrders(orders, container) {
        const statsPanel = document.getElementById('hurtStatsPanel');

        if (!orders || orders.length === 0) {
            if (statsPanel) statsPanel.style.display = 'none';
            container.innerHTML = `
            <div class="empty-state">
                <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1" stroke-linecap="round" stroke-linejoin="round" style="color: var(--gray-400); margin-bottom: 1rem;">
                    <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path>
                    <polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline>
                    <line x1="12" y1="22.08" x2="12" y2="12"></line>
                </svg>
                <h3>Brak zamówień hurtowych</h3>
                <p>W tym dziale nie ma obecnie żadnych zamówień.</p>
            </div>`;
            return;
        }

        if (statsPanel) statsPanel.style.display = 'block';

        // Fetch sub-items for all orders in parallel
        const subItemsPromises = orders.map((order) => loadHurtOrderSubItems(order.id));
        const allSubItems = await Promise.all(subItemsPromises);

        // Build enriched order data
        const enrichedOrders = orders.map((order, idx) => {
            const items = allSubItems[idx];
            let totalQty = 0;
            let completedQty = 0;
            let remainingQty = 0;
            const workload = {};
            const completions = {};

            items.forEach((item) => {
                const qty = parseInt(item['Ilość'] || item.Ilość || item.quantity || 0, 10) || 0;
                const status = (item.Status || '').trim().toLowerCase();
                const person = item.Osoba || item.osoba || 'Nieprzypisane';
                const isDone = status === 'gotowe' || status === 'gotowy';
                const completedBy = item['Gotowe przez'] || item.completedBy || '';

                totalQty += qty;
                if (isDone) {
                    completedQty += qty;
                } else {
                    remainingQty += qty;
                }

                if (!workload[person]) workload[person] = { total: 0, done: 0, remaining: 0 };
                workload[person].total += qty;
                if (isDone) workload[person].done += qty;
                else workload[person].remaining += qty;

                // Track who marked as done
                if (isDone && completedBy) {
                    if (!completions[completedBy]) completions[completedBy] = { qty: 0, items: 0 };
                    completions[completedBy].qty += qty;
                    completions[completedBy].items += 1;
                } else if (isDone && person) {
                    if (!completions[person]) completions[person] = { qty: 0, items: 0 };
                    completions[person].qty += qty;
                    completions[person].items += 1;
                }
            });

            return {
                ...order,
                _items: items,
                _totalQty: totalQty,
                _completedQty: completedQty,
                _remainingQty: remainingQty,
                _itemCount: items.length,
                _workload: workload,
                _completions: completions,
                _progressPct: totalQty > 0 ? Math.round((completedQty / totalQty) * 100) : 0,
            };
        });

        currentOrdersList = enrichedOrders;

        generateHurtStats(enrichedOrders);

        // Render order cards
        container.innerHTML = enrichedOrders
            .map((order) => {
                const dateTo =
                    order.dateTo && order.dateTo !== '-' && order.dateTo !== ''
                        ? new Date(order.dateTo).toLocaleDateString('pl-PL')
                        : null;
                const isOverdue = dateTo && new Date(order.dateTo) < new Date();
                const company = order.company || order.name || 'Nieznana firma';
                const pct = order._progressPct;
                const progressColor = pct >= 100 ? '#10b981' : pct >= 50 ? '#3b82f6' : '#f59e0b';

                return `
            <div class="order-card modern-card" onclick="event.stopPropagation(); viewOrderDetails('${order.id}', 'hurt')">
                <div class="card-status-strip ${order.archivedAt ? 'archived' : 'active'}"></div>
                <div class="card-content">
                    <div class="card-header">
                        <div style="display: flex; justify-content: space-between; align-items: start; gap: 1rem;">
                            <div>
                                <span class="order-id">#${order.id}</span>
                                <h3 class="card-title" title="${order.name}">${order.name || 'Bez nazwy'}</h3>
                            </div>
                            <span class="status-badge ${order.archivedAt ? 'archived' : 'active'}">
                                ${order.archivedAt ? 'Zarchiwizowane' : 'Aktywne'}
                            </span>
                        </div>
                    </div>
                    
                    <div class="card-body">
                        <div class="info-item">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>
                            <span><strong>Firma:</strong> ${company}</span>
                        </div>
                        <div class="info-item highlight">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path></svg>
                            <span><strong>Pozycje:</strong> ${order._itemCount} | <strong>Łącznie szt.:</strong> ${order._totalQty}</span>
                        </div>
                        <div class="info-item">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>
                            <span><strong>Gotowe:</strong> ${order._completedQty} szt. | <strong>Pozostałe:</strong> ${order._remainingQty} szt.</span>
                        </div>
                        ${
                            dateTo
                                ? `
                        <div class="info-item ${isOverdue ? 'date' : ''}" style="${isOverdue ? 'color: #ef4444; font-weight: 600;' : ''}">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>
                            <span><strong>Termin:</strong> ${dateTo} ${isOverdue ? '⚠️ PO TERMINIE' : ''}</span>
                        </div>`
                                : ''
                        }
                        ${
                            order.uwagi
                                ? `
                        <div class="info-item">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path></svg>
                            <span style="font-style: italic; font-size: 0.85rem;">${order.uwagi}</span>
                        </div>`
                                : ''
                        }
                        <!-- Progress Bar -->
                        <div style="margin-top: 0.5rem;">
                            <div style="display: flex; justify-content: space-between; font-size: 0.8rem; margin-bottom: 4px; color: #475569;">
                                <span>Postęp produkcji</span>
                                <span style="font-weight: 600; color: ${progressColor};">${pct}%</span>
                            </div>
                            <div style="background: #e2e8f0; border-radius: 6px; height: 8px; overflow: hidden;">
                                <div style="background: ${progressColor}; height: 100%; width: ${pct}%; border-radius: 6px; transition: width 0.5s ease;"></div>
                            </div>
                        </div>
                    </div>

                    <div class="card-actions">
                        <button class="action-btn btn-details" onclick="viewOrderDetails('${order.id}', 'hurt')" title="Szczegóły">
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>
                        </button>
                    </div>
                </div>
            </div>
        `;
            })
            .join('');
    }

    function generateHurtStats(enrichedOrders) {
        let totalQty = 0,
            completedQty = 0,
            remainingQty = 0,
            completedTodayQty = 0;
        let nearestDeadline = null;
        let nearestDeadlineOrderName = '';
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const tomorrow = new Date(today);
        tomorrow.setDate(tomorrow.getDate() + 1);

        const getCompletionDate = (item) => {
            const value =
                item.completedAt ||
                item.completed_at ||
                item['Data gotowe'] ||
                item['Data Gotowe'] ||
                item['Gotowe data'] ||
                item['Gotowe Data'] ||
                item['Data zakończenia'] ||
                item.updatedAt ||
                item.updated_at;

            if (!value) return null;
            const date = new Date(value);
            return Number.isNaN(date.getTime()) ? null : date;
        };

        enrichedOrders.forEach((order) => {
            if (order.archivedAt) return; // skip archived

            totalQty += order._totalQty;
            completedQty += order._completedQty;
            remainingQty += order._remainingQty;

            (order._items || []).forEach((item) => {
                const status = String(item.Status || '')
                    .trim()
                    .toLowerCase();
                const isDone = status === 'gotowe' || status === 'gotowy';
                if (!isDone) return;

                const completedDate = getCompletionDate(item);
                if (!completedDate || completedDate < today || completedDate >= tomorrow) return;

                const qty = parseInt(item['Ilość'] || item.Ilość || item.quantity || 0, 10) || 0;
                completedTodayQty += qty;
            });

            // Find nearest deadline
            if (order.dateTo && order.dateTo !== '-' && order.dateTo !== '') {
                const d = new Date(order.dateTo);
                if (!isNaN(d.getTime()) && (!nearestDeadline || d < nearestDeadline)) {
                    nearestDeadline = d;
                    nearestDeadlineOrderName = order.name;
                }
            }
        });

        // Update summary cards
        const el = (id) => document.getElementById(id);
        if (el('hurtTotalQty'))
            el('hurtTotalQty').textContent = totalQty.toLocaleString('pl-PL') + ' szt.';
        if (el('hurtCompletedQty'))
            el('hurtCompletedQty').textContent = completedQty.toLocaleString('pl-PL') + ' szt.';
        if (el('hurtCompletedTodayQty'))
            el('hurtCompletedTodayQty').textContent =
                completedTodayQty.toLocaleString('pl-PL') + ' szt.';
        if (el('hurtRemainingQty'))
            el('hurtRemainingQty').textContent = remainingQty.toLocaleString('pl-PL') + ' szt.';

        if (el('hurtNearestDeadline')) {
            if (nearestDeadline) {
                const isOverdue = nearestDeadline < new Date();
                el('hurtNearestDeadline').textContent = nearestDeadline.toLocaleDateString('pl-PL');
                el('hurtNearestDeadline').style.color = isOverdue ? '#ef4444' : '#3b82f6';
                if (el('hurtNearestDeadlineOrder')) {
                    el('hurtNearestDeadlineOrder').textContent =
                        nearestDeadlineOrderName + (isOverdue ? ' ⚠️ PO TERMINIE' : '');
                }
            } else {
                el('hurtNearestDeadline').textContent = 'Brak terminów';
                el('hurtNearestDeadline').style.color = '#94a3b8';
                if (el('hurtNearestDeadlineOrder')) el('hurtNearestDeadlineOrder').textContent = '';
            }
        }

        // Worker Productivity Ranking

        const rankingBody = el('hurtRankingBody');

        if (rankingBody) {
            const globalCompletions = {};

            enrichedOrders.forEach((order) => {
                if (order.archivedAt) return;

                Object.entries(order._completions || {}).forEach(([person, data]) => {
                    if (!globalCompletions[person])
                        globalCompletions[person] = { qty: 0, items: 0 };

                    globalCompletions[person].qty += data.qty;

                    globalCompletions[person].items += data.items;
                });
            });

            const sortedWorkers = Object.entries(globalCompletions)

                .sort((a, b) => b[1].qty - a[1].qty);

            const totalCompletedAll = sortedWorkers.reduce((sum, [, d]) => sum + d.qty, 0);

            const medals = ['🥇', '🥈', '🥉'];

            if (sortedWorkers.length === 0) {
                rankingBody.innerHTML =
                    '<tr><td colspan="5" style="text-align:center; color:#94a3b8;">Brak danych o ukończeniach</td></tr>';
            } else {
                rankingBody.innerHTML = sortedWorkers
                    .map(([person, data], idx) => {
                        const pct =
                            totalCompletedAll > 0
                                ? Math.round((data.qty / totalCompletedAll) * 100)
                                : 0;

                        const medal = idx < 3 ? medals[idx] : idx + 1;

                        const rowBg =
                            idx === 0
                                ? 'background: linear-gradient(90deg, #fefce8, #fff);'
                                : idx === 1
                                  ? 'background: linear-gradient(90deg, #f1f5f9, #fff);'
                                  : idx === 2
                                    ? 'background: linear-gradient(90deg, #fff7ed, #fff);'
                                    : '';

                        return `

                        <tr style="${rowBg}">

                            <td style="text-align: center; font-size: 1.2rem;">${medal}</td>

                            <td style="font-weight: ${idx < 3 ? '700' : '500'};">${person}</td>

                            <td style="text-align: center; font-weight: 600; color: #10b981;">${data.qty.toLocaleString('pl-PL')}</td>

                            <td style="text-align: center;">${data.items}</td>

                            <td style="min-width: 100px;">

                                <div style="display: flex; align-items: center; gap: 6px;">

                                    <div style="flex: 1; background: #e2e8f0; border-radius: 4px; height: 8px; overflow: hidden;">

                                        <div style="background: ${idx === 0 ? '#f59e0b' : idx === 1 ? '#94a3b8' : idx === 2 ? '#cd7f32' : '#3b82f6'}; height: 100%; width: ${pct}%; border-radius: 4px;"></div>

                                    </div>

                                    <span style="font-size: 0.8rem; font-weight: 600; min-width: 36px;">${pct}%</span>

                                </div>

                            </td>

                        </tr>

                    `;
                    })
                    .join('');
            }
        }
    }

    // LASER MANAGEMENT
    let currentLaserType = '';
    let currentLaserSource = 'hurt';
    let availableLasers = [];

    function getLaserOrderSource(order) {
        return order?._type === 'shortage' ? 'braki' : 'hurt';
    }

    function getFilteredLaserOrders() {
        return allAggregatedOrders.filter(
            (order) => getLaserOrderSource(order) === currentLaserSource,
        );
    }

    function initializeLaserSourceTabs() {
        const sourceTabs = document.querySelectorAll('#adminLaserSourceTabs .order-type-tab');
        sourceTabs.forEach((tab) => {
            tab.onclick = function () {
                sourceTabs.forEach((item) => item.classList.remove('active'));
                this.classList.add('active');
                currentLaserSource = this.dataset.source || 'hurt';
                const list = document.getElementById('laserOrdersList');
                if (list) renderLaserOrders(getFilteredLaserOrders(), list);
            };
        });
    }

    async function loadLaserTypes() {
        try {
            const response = await fetch('/api/laser/types');
            if (!response.ok) throw new Error(`Server returned ${response.status}`);
            availableLasers = await response.json();
        } catch (error) {
            console.error('Error loading laser types:', error);
            availableLasers = [];
        }

        const tabsContainer = document.getElementById('adminLaserTypeTabs');
        if (tabsContainer) {
            tabsContainer.innerHTML = '';
            availableLasers.forEach((laser, index) => {
                const button = document.createElement('button');
                button.type = 'button';
                button.className = `laser-type-tab${index === 0 ? ' active' : ''}`;
                button.dataset.type = laser.name;
                button.textContent = laser.name;
                tabsContainer.appendChild(button);
            });
        }

        const productLaser = document.getElementById('productLaser');
        if (productLaser) {
            const selected = productLaser.value;
            productLaser.innerHTML = [
                `<option value="brak" ${selected === 'brak' || !selected ? 'selected' : ''}>-- Brak --</option>`,
                ...availableLasers.map(
                    (laser) =>
                        `<option value="${escapeHtml(laser.name)}" ${selected === laser.name ? 'selected' : ''}>${escapeHtml(laser.name)}</option>`,
                ),
            ].join('');
        }

        currentLaserType = currentLaserType || availableLasers[0]?.name || '';
    }

    async function loadLaserOrders() {
        const list = document.getElementById('laserOrdersList');
        if (!list) return;

        list.innerHTML = '<div class="loading">Ładowanie zamówień dla lasera...</div>';

        if (!availableLasers.length) {
            await loadLaserTypes();
        }

        if (!currentLaserType) {
            list.innerHTML = '<div class="empty-state">Brak aktywnych laserów w bazie.</div>';
            return;
        }

        initializeLaserSourceTabs();

        // Initialize laser type tabs if not already done
        const laserTypeTabs = document.querySelectorAll('.laser-type-tab');
        laserTypeTabs.forEach((tab) => {
            tab.onclick = function () {
                laserTypeTabs.forEach((t) => t.classList.remove('active'));
                this.classList.add('active');
                currentLaserType = this.dataset.type;
                loadLaserOrders();
            };
        });

        try {
            const response = await fetch(
                `/api/laser/orders?type=${encodeURIComponent(currentLaserType)}`,
            );
            if (!response.ok) throw new Error(`Server returned ${response.status}`);
            const filteredOrders = await response.json();
            allAggregatedOrders = filteredOrders;

            await preloadProductData('progi');
            renderLaserOrders(getFilteredLaserOrders(), list);
        } catch (error) {
            console.error('Error loading laser orders:', error);
            list.innerHTML = '<div class="error">Błąd podczas ładowania zamówień lasera</div>';
        }
    }

    function renderLaserOrders(orders, container) {
        if (!orders || orders.length === 0) {
            container.innerHTML = `
            <div class="empty-state">
                <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1" stroke-linecap="round" stroke-linejoin="round" style="color: var(--gray-400); margin-bottom: 1rem;">
                    <circle cx="12" cy="12" r="10"></circle>
                    <line x1="12" y1="8" x2="12" y2="12"></line>
                    <line x1="12" y1="16" x2="12.01" y2="16"></line>
                </svg>
                <h3>Brak zleceń dla ${currentLaserType}</h3>
                <p>Nie ma aktywnych zleceń ze źródła ${currentLaserSource === 'hurt' ? 'Hurt' : 'Braki'} dla tego lasera.</p>
            </div>`;
            return;
        }

        container.innerHTML = `
        <div class="orders-list">
            ${orders
                .map((order) => {
                    const date = order['Data dodania']
                        ? new Date(order['Data dodania']).toLocaleDateString('pl-PL')
                        : 'Brak daty';
                    const sourceType = getLaserOrderSource(order);
                    const statusClass = getOrderStatusClass(order, sourceType);
                    const statusText = getOrderStatusText(order, sourceType);

                    const dept = order._dept;

                    const skuCode = order['SKU'] || order.sku || order.Kod;
                    const dxfFiles =
                        productCache[dept]?.find(
                            (p) =>
                                (p.SKU && String(p.SKU) === String(skuCode)) ||
                                (p.Kod && String(p.Kod) === String(skuCode)),
                        )?.sourceDetails?.dxfFiles || [];
                    const dxfUrl = dxfFiles.length ? dxfFiles[0] : null;

                    return `
                    <div class="order-card modern-card" onclick="event.stopPropagation(); viewOrderDetails('${order.id}', '${sourceType}', '${order._dept}')">
                        <div class="card-status-strip ${statusClass}"></div>
                        <div class="card-content">
                            <div class="card-header">
                                <div style="display: flex; justify-content: space-between; align-items: start; gap: 1rem;">
                                    <div style="display: flex; gap: 1rem; align-items: center;">
                                        <div>
                                            <span class="order-id">${dept.toUpperCase()} #${order.id}</span>
                                            <h3 class="card-title" title="${order.Nazwa || order.name}">${order.Nazwa || order.name || 'Bez nazwy'}</h3>
                                        </div>
                                    </div>
                                    <span class="status-badge ${statusClass}">${statusText}</span>
                                </div>
                            </div>
                            
                            <div class="card-body">
                                <div class="info-item">
                                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path></svg>
                                    <span><strong>SKU:</strong> ${order['SKU'] || order.sku || '-'}</span>
                                </div>
                                <div class="info-item highlight">
                                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>
                                    <span><strong>Sztuki:</strong> ${order.Sztuki || order.quantity || 0}</span>
                                </div>
                                ${
                                    order.Uwagi || order.remarks || order.notes
                                        ? `
                                <div class="info-item">
                                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path></svg>
                                    <span style="font-style: italic; font-size: 0.85rem;">${order.Uwagi || order.remarks || order.notes}</span>
                                </div>`
                                        : ''
                                }
                                <div class="info-item date">
                                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>
                                    <span>${date}</span>
                                </div>
                            </div>
                            <div class="card-actions">
                                ${
                                    dxfUrl
                                        ? `<a href="${dxfUrl}" class="action-btn btn-details" style="text-decoration: none;" download title="Pobierz DXF">
                                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                                        <polyline points="7 10 12 15 17 10"></polyline>
                                        <line x1="12" y1="15" x2="12" y2="3"></line>
                                    </svg>
                                    DXF
                                </a>`
                                        : '<span class="laser-dxf-missing">Brak DXF</span>'
                                }
                            </div>
                        </div>
                    </div>
                `;
                })
                .join('')}
        </div>
    `;
    }

    function renderOrders(orders, orderType, container) {
        if (!orders || orders.length === 0) {
            container.innerHTML = `
            <div class="empty-state">
                <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1" stroke-linecap="round" stroke-linejoin="round" style="color: var(--gray-400); margin-bottom: 1rem;">
                    <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path>
                    <polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline>
                    <line x1="12" y1="22.08" x2="12" y2="12"></line>
                </svg>
                <h3>Brak zamówień</h3>
                <p>W tym dziale nie ma obecnie żadnych aktywnych zamówień.</p>
            </div>`;
            return;
        }

        container.innerHTML = orders
            .map((order) => {
                const date = order['Data dodania']
                    ? new Date(order['Data dodania']).toLocaleDateString('pl-PL')
                    : 'Brak daty';
                const statusClass = getOrderStatusClass(order, orderType);
                const statusText = getOrderStatusText(order, orderType);
                const isBraki = orderType === 'braki';

                // Find product image
                let imageUrl = null;
                if (!isBraki && productCache[currentProductionDepartment]) {
                    const sku = order['SKU'] || order.sku || order.Kod;
                    const product = productCache[currentProductionDepartment].find(
                        (p) =>
                            (p.SKU && String(p.SKU) === String(sku)) ||
                            (p.Kod && String(p.Kod) === String(sku)),
                    );

                    imageUrl = getFirstProductImagePath(product);
                }

                return `
            <div class="order-card modern-card" onclick="event.stopPropagation(); viewOrderDetails('${order.id}', '${orderType}')">
                <div class="card-status-strip ${statusClass}"></div>
                <div class="card-content">
                    <div class="card-header">
                        <div style="display: flex; justify-content: space-between; align-items: start; gap: 1rem;">
                            <div style="display: flex; gap: 1rem; align-items: center;">
                                ${imageUrl ? `<img src="${imageUrl}" class="product-thumbnail" alt="Product" onclick="event.stopPropagation(); window.open('${imageUrl}', '_blank')">` : ''}
                                <div>
                                    <span class="order-id">#${order.id}</span>
                                    <h3 class="card-title" title="${order.Nazwa || order.name}">${order.Nazwa || order.name || 'Bez nazwy'}</h3>
                                </div>
                            </div>
                            <span class="status-badge ${statusClass}">${statusText}</span>
                        </div>
                    </div>
                    
                    <div class="card-body">
                        <div class="info-item">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path></svg>
                            <span><strong>SKU:</strong> ${order['SKU'] || order.sku || '-'}</span>
                        </div>
                        <div class="info-item">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 8a2 2 0 0 1-2 2h-1a2 2 0 0 0-2 2v8a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h1a2 2 0 0 0 2-2V3a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v1"></path><rect x="14" y="8" width="10" height="12" rx="2"></rect></svg>
                            <span><strong>Wymiar:</strong> ${order.Wymiar || order.dimension || '-'}</span>
                        </div>
                        <div class="info-item highlight">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>
                            <span><strong>Sztuki:</strong> ${order.Sztuki || order.quantity || 0}</span>
                        </div>
                        ${
                            order.Do && order.kto
                                ? `
                        <div class="info-item">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>
                            <span><strong>Dla:</strong> ${order.Do.kto}</span>
                        </div>`
                                : ''
                        }
                        <div class="info-item date">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>
                            <span>${date}</span>
                        </div>
                    </div>

                    <div class="card-actions${isBraki ? ' card-actions--with-transfer' : ''}">
                        <button class="action-btn btn-details" onclick="viewOrderDetails('${order.id}', '${orderType}')" title="Szczegóły">
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>
                        </button>
                        ${
                            orderType === 'braki' && !isShortageDone(order)
                                ? `<button class="action-btn btn-resolve" onclick="resolveOrder('${order.id}', '${currentProductionDepartment}')" title="Oznacz jako gotowe">
                                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline></svg>
                            </button>`
                                : ''
                        }
                        ${
                            isBraki
                                ? `<button class="action-btn btn-transfer" onclick="event.stopPropagation(); openMoveOrderDepartmentModal('${escapeJsString(order.id)}', '${escapeJsString(orderType)}', '${escapeJsString(currentProductionDepartment)}')" title="Zmień dział">
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2 2 7l10 5 10-5-10-5Z"></path><path d="m2 17 10 5 10-5"></path><path d="m2 12 10 5 10-5"></path></svg>
                        </button>`
                                : ''
                        }
                    </div>
                </div>
            </div>
        `;
            })
            .join('');
    }

    function renderGroupedOrders(stats, container) {
        const ordersByDate = stats.ordersByDate;

        if (!ordersByDate || Object.keys(ordersByDate).length === 0) {
            container.innerHTML = '<div class="empty-state">Brak zamówień do wyświetlenia</div>';
            return;
        }

        container.innerHTML = Object.entries(ordersByDate)
            .map(([orderKey, orderData]) => {
                return `
            <div class="order-card expandable" onclick="toggleOrderDetails('${orderKey}')">
                <div class="order-header">
                    <h3 class="order-title">${orderKey}</h3>
                    <div class="order-meta">
                        <span class="order-count">${orderData.orderCount} zamówień</span>
                        <span class="order-total">Razem: ${orderData.totalProducts} szt.</span>
                    </div>
                </div>
                <div class="order-summary">
                    <p><strong>Firma:</strong> ${orderData.customer}</p>
                    <p><strong>Data:</strong> ${orderData.date.toLocaleDateString('pl-PL')}</p>
                    <p><strong>Zamówienia:</strong> ${orderData.orderNames.join(', ')}</p>
                </div>
                <div class="order-details" id="details-${orderKey.replace(/[^a-zA-Z0-9]/g, '_')}" style="display: none;">
                    ${orderData.individualOrders
                        .map(
                            (order) => `
                        <div class="individual-order">
                            <h4>${order.name}</h4>
                            <p><strong>ID:</strong> ${order.id}</p>
                            <p><strong>Ilość:</strong> ${order.totalOrders || 1} szt.</p>
                            ${order.archivedAt ? `<p><strong>Data archiwizacji:</strong> ${new Date(order.archivedAt).toLocaleDateString('pl-PL')}</p>` : ''}
                        </div>
                    `,
                        )
                        .join('')}
                </div>
            </div>
        `;
            })
            .join('');
    }

    function getOrderStatusClass(order, orderType) {
        if (order?._type === 'warehouse-master') {
            return order.archivedAt ? 'archived' : 'active';
        }
        if (orderType === 'hurt') {
            return order.archivedAt ? 'archived' : 'active';
        } else {
            if (isShortageDone(order)) return 'resolved';
            switch (order.Status) {
                case 'Gotowe':
                    return 'resolved';
                case 'Do zrobienia':
                    return 'pending';
                default:
                    return 'active';
            }
        }
    }

    function getOrderStatusText(order, orderType) {
        if (order?._type === 'warehouse-master') {
            return order.statusLabel || order.status || 'Aktywne';
        }
        if (orderType === 'hurt') {
            return order.archivedAt ? 'Zarchiwizowane' : 'Aktywne';
        } else {
            if (isShortageDone(order)) return 'Rozwiązane';
            switch (order.Status) {
                case 'Gotowe':
                    return 'Rozwiązane';
                case 'Do zrobienia':
                    return 'Do zrobienia';
                case 'Wycięte':
                    return 'Wycięte';
                case 'Obiecane':
                    return 'Obiecane';
                default:
                    return order.Status || 'Nieznany';
            }
        }
    }

    function getShortageStatusCode(order) {
        return String(order?.StatusCode || order?.Status || '')
            .trim()
            .toUpperCase();
    }

    function isShortageDone(order) {
        const statusCode = getShortageStatusCode(order);
        const statusLabel = String(order?.Status || '')
            .trim()
            .toLowerCase();
        return statusCode === 'DONE' || statusLabel === 'gotowe';
    }

    function renderProducts(products) {
        const list = document.getElementById('productsList');
        if (!products || products.length === 0) {
            list.innerHTML = '<div class="empty-state">Brak produktów do wyświetlenia</div>';
            renderProductsPagination();
            return;
        }

        // Get product key names based on department
        const getProductName = (product) => {
            return product.Model || product.details?.Model || product.name || 'Bez nazwy';
        };

        const getProductCode = (product) => {
            return product.SKU || product.details?.SKU || product.id || 'Brak kodu';
        };
        const getProductDimension = (product) =>
            product['szt.'] || product.details?.['szt.'] || product.Wymiar || '';
        const getProductAssignee = (product) =>
            product.assignedTo || product.details?.assignedTo || '';
        const getProductWeight = (product) =>
            product.Waga || product.details?.Waga || product.weight || '';
        const getProductDepartmentName = (product) => {
            const departmentId = product.category || currentDepartment;
            const department = availableProductDepartments.find((item) => item.id === departmentId);
            return department?.name || departmentId || '';
        };
        const getDxfCount = (product) => product.details?.sourceDetails?.dxfFiles?.length || 0;
        const getProductPhotoNameText = (product) => {
            const filenames = getProductPhotoFileNames(product);
            return filenames.length ? filenames.join(', ') : '';
        };
        const getManufacturingText = (product) => product.details?.Wytwarzanie?.text || '';
        const getFilledText = (value, fallback = 'Brak uzupełnienia') => {
            const normalized = String(value ?? '').trim();
            return normalized ? escapeHtml(normalized) : fallback;
        };

        list.innerHTML = products
            .map((product, index) => {
                const dxfCount = getDxfCount(product);
                const photoName = getProductPhotoNameText(product);
                const laser = product.Laser;

                return `
            <div class="product-card">
                <div class="product-header">
                    <div class="product-title-group">
                        <h3 class="product-name">
                            ${getFilledText(getProductName(product), 'Bez nazwy')}
                        </h3>

                        <span class="product-code">
                            ${getFilledText(getProductCode(product), 'Brak kodu')}
                        </span>
                    </div>
                </div>

                <div class="product-info">
                    <div class="product-row">
                        <span class="product-label">Dział</span>
                        <strong class="product-value">
                            ${getFilledText(getProductDepartmentName(product), 'Brak działu')}
                        </strong>
                    </div>

                    <div class="product-row">
                        <span class="product-label">Wymiar</span>
                        <strong class="product-value">
                            ${getFilledText(getProductDimension(product))}
                        </strong>
                    </div>

                    <div class="product-row">
                        <span class="product-label">Waga</span>
                        <strong class="product-value">
                            ${getFilledText(getProductWeight(product))}
                        </strong>
                    </div>

                    <div class="product-row">
                        <span class="product-label">Przypisany do</span>
                        <strong class="product-value">
                            ${getFilledText(getProductAssignee(product), 'Brak przypisania')}
                        </strong>
                    </div>

                    <div class="product-row">
                        <span class="product-label">Wytwarzanie</span>
                        <strong class="product-value">
                            ${getFilledText(getManufacturingText(product))}
                        </strong>
                    </div>

                    <div class="product-resources">
                        <span class="product-badge ${
                            dxfCount ? 'product-badge-success' : 'product-badge-muted'
                        }">
                            <svg
                                width="14"
                                height="14"
                                viewBox="0 0 24 24"
                                fill="currentColor"
                            >
                                <path d="M14 2H6C4.9 2 4 2.9 4 4v16c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V8l-6-6zm1 7V3.5L20.5 9H15z"/>
                            </svg>

                            ${dxfCount ? `DXF: ${dxfCount} plik(ów)` : 'Brak DXF'}
                        </span>

                        <span class="product-badge ${
                            photoName ? 'product-badge-success' : 'product-badge-muted'
                        }">
                            <svg
                                width="14"
                                height="14"
                                viewBox="0 0 24 24"
                                fill="currentColor"
                            >
                                <path d="M21 19V5c0-1.1-.9-2-2-2H5C3.9 3 3 3.9 3 5v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2zM8.5 11.5l2.5 3.01L14.5 10l4.5 6H5l3.5-4.5z"/>
                            </svg>

                            ${photoName ? `Zdjęcie: ${photoName}` : 'Brak zdjęcia'}
                        </span>

                        <span class="product-badge ${
                            laser ? 'product-badge-primary' : 'product-badge-muted'
                        }">
                            <svg
                                width="14"
                                height="14"
                                viewBox="0 0 24 24"
                                fill="currentColor"
                            >
                                <path d="M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2zm0 18a8 8 0 1 1 8-8 8 8 0 0 1-8 8zm0-9a1 1 0 1 0 1 1 1 1 0 0 0-1-1z"/>
                            </svg>

                            Laser: ${getFilledText(laser)}
                        </span>
                    </div>
                </div>

                <div class="product-actions">
                    <button
                        type="button"
                        class="btn btn-primary"
                        onclick="editProduct(${index})"
                    >
                        <svg
                            width="14"
                            height="14"
                            viewBox="0 0 24 24"
                            fill="currentColor"
                        >
                            <path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04c.39-.39.39-1.02 0-1.41l-2.34-2.34c-.39-.39-1.02-.39-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z"/>
                        </svg>

                        Edytuj
                    </button>

                    <button
                        type="button"
                        class="btn btn-danger"
                        onclick="deleteProduct(${index})"
                    >
                        <svg
                            width="14"
                            height="14"
                            viewBox="0 0 24 24"
                            fill="currentColor"
                        >
                            <path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/>
                        </svg>

                        Usuń
                    </button>
                </div>
            </div>
        `;
            })
            .join('');
    }

    function renderProductsPagination() {
        const pagination = document.getElementById('productsPagination');
        if (!pagination) return;

        if (productsTotalPages <= 1) {
            pagination.innerHTML = '';
            return;
        }

        const startItem = (productsPage - 1) * PRODUCTS_PER_PAGE + 1;
        const endItem = Math.min(productsPage * PRODUCTS_PER_PAGE, productsTotal);
        const pages = buildProductPageButtons();

        pagination.innerHTML = `
            <div class="pagination-summary">Produkty ${startItem}-${endItem} z ${productsTotal}</div>
            <div class="pagination-controls">
                <button class="btn btn-sm btn-secondary" ${productsPage === 1 ? 'disabled' : ''} onclick="changeProductsPage(${productsPage - 1})">Poprzednia</button>
                ${pages
                    .map((page) =>
                        page === '...'
                            ? '<span class="pagination-ellipsis">...</span>'
                            : `<button class="btn btn-sm ${page === productsPage ? 'btn-primary' : 'btn-secondary'}" onclick="changeProductsPage(${page})">${page}</button>`,
                    )
                    .join('')}
                <button class="btn btn-sm btn-secondary" ${productsPage === productsTotalPages ? 'disabled' : ''} onclick="changeProductsPage(${productsPage + 1})">Następna</button>
            </div>
        `;
    }

    function buildProductPageButtons() {
        const pages = new Set([1, productsTotalPages]);
        for (let page = productsPage - 2; page <= productsPage + 2; page++) {
            if (page >= 1 && page <= productsTotalPages) pages.add(page);
        }

        const sortedPages = [...pages].sort((first, second) => first - second);
        return sortedPages.flatMap((page, index) => {
            if (index === 0 || page === sortedPages[index - 1] + 1) return [page];
            return ['...', page];
        });
    }

    async function loadDepartmentsForFilters() {
        let departments = availableProductDepartments;
        try {
            const response = await fetch(`${SERVER_URL}/api/products/departments`);
            if (response.ok) {
                departments = await response.json();
                availableProductDepartments = departments.length
                    ? departments
                    : availableProductDepartments;
                departments = availableProductDepartments;
            }
        } catch (error) {
            console.error('Error loading product departments:', error);
        }

        const selectors = [
            'productDepartmentFilter',
            'productDepartment',
            'productionDepartment',
            'statsDepartment',
            'reportDepartment',
            'reportDepartmentFilter',
        ];
        selectors.forEach((selectorId) => {
            const select = document.getElementById(selectorId);
            if (select) {
                const selectedValue = select.value;
                const emptyOption = selectorId.startsWith('report')
                    ? '<option value="">Wybierz dzia\u0142</option>'
                    : selectorId === 'statsDepartment'
                      ? '<option value="all">Wszystkie dzia\u0142y</option>'
                      : '';
                select.innerHTML =
                    emptyOption +
                    departments
                        .map(
                            (dept) =>
                                `<option value="${escapeHtml(dept.id)}">${escapeHtml(dept.name)}</option>`,
                        )
                        .join('');
                if (
                    selectedValue &&
                    [...select.options].some((option) => option.value === selectedValue)
                ) {
                    select.value = selectedValue;
                }
            }
        });

        if (!departments.some((department) => department.id === currentDepartment)) {
            currentDepartment = departments[0]?.id || 'progi';
        }
        const productDepartmentSelect = document.getElementById('productDepartment');
        if (productDepartmentSelect) productDepartmentSelect.value = currentDepartment;
        const productDepartmentFilter = document.getElementById('productDepartmentFilter');
        if (productDepartmentFilter) productDepartmentFilter.value = currentDepartment;
    }

    // Department details removed - now using products management

    function loadDepartmentChart(department) {
        const ctx = document.getElementById('departmentPerformanceChart');
        if (!ctx) return;

        new Chart(ctx, {
            type: 'line',
            data: {
                labels: ['Styczeń', 'Luty', 'Marzec', 'Kwiecień', 'Maj', 'Czerwiec'],
                datasets: [
                    {
                        label: 'Ukończone zadania',
                        data: [12, 19, 3, 5, 2, 3],
                        borderColor: '#2563eb',
                        backgroundColor: 'rgba(37, 99, 235, 0.1)',
                        tension: 0.4,
                    },
                ],
            },
            options: {
                responsive: true,
                plugins: {
                    legend: {
                        position: 'top',
                    },
                },
            },
        });
    }

    // ===== STATISTICS DASHBOARD =====
    let statsCharts = {}; // Track chart instances for cleanup
    window.loadStatistics = loadStatistics; // Make globally accessible for refresh button
    window.openClearStatsModal = openClearStatsModal;
    window.closeClearStatsModal = closeClearStatsModal;
    window.clearStatistics = clearStatistics;

    // Allowed companies list - same as defined in progi/menu.html.
    const ALLOWED_COMPANIES = [
        'Polcar',
        'Intercars',
        'Intercars Rumunia',
        'EasyParts',
        'EBH',
        'Remparta',
        'Shodi',
        '4Cars',
        'Signeda',
        'CentralPanels',
        'Tescar',
        'ACI-Auto',
        'Komir',
        'Klokkerholm',
        'G-13',
        'Inne',
    ];

    function filterCompanyByAllowedList(companyName) {
        if (!companyName) return null;
        const normalizedInput = companyName
            .toLowerCase()
            .trim()
            .replace(/[^a-z0-9]/g, '')
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '');

        for (const allowed of ALLOWED_COMPANIES) {
            const normalizedAllowed = allowed
                .toLowerCase()
                .trim()
                .replace(/[^a-z0-9]/g, '')
                .normalize('NFD')
                .replace(/[\u0300-\u036f]/g, '');
            if (normalizedInput === normalizedAllowed) {
                return allowed;
            }
        }
        return null;
    }

    function filterCompaniesOrFallback(companies) {
        const source = Array.isArray(companies) ? companies : [];
        const filtered = source.filter((company) => filterCompanyByAllowedList(company.name));
        return filtered.length > 0 ? filtered : source;
    }

    async function loadStatistics() {
        const loading = document.getElementById('statsLoading');
        const content = document.getElementById('statsContent');
        const department = document.getElementById('statsDepartment')?.value || 'all';
        const dateFrom = document.getElementById('statsDateFrom')?.value || '';
        const dateTo = document.getElementById('statsDateTo')?.value || '';

        if (dateFrom && dateTo && dateFrom > dateTo) {
            showNotification(
                'Data od nie mo\u017ce by\u0107 p\u00f3\u017aniejsza ni\u017c data do',
                'error',
            );
            return;
        }

        if (loading) loading.style.display = 'block';
        if (content) content.style.display = 'none';

        try {
            const params = new URLSearchParams({ department });
            if (dateFrom) params.set('dateFrom', dateFrom);
            if (dateTo) params.set('dateTo', dateTo);
            const response = await fetch(`${SERVER_URL}/api/admin/statistics?${params.toString()}`);
            if (!response.ok) throw new Error('Failed to load statistics');
            const data = await response.json();

            if (loading) loading.style.display = 'none';
            if (content) content.style.display = 'block';

            renderStatisticsCards(data);
            renderStatisticsCharts(data);
        } catch (error) {
            console.error('Error loading statistics:', error);
            if (loading)
                loading.innerHTML =
                    '<div style="color: #ef4444;">❌ Błąd ładowania statystyk</div>';
        }
    }

    function openClearStatsModal() {
        const modal = document.getElementById('clearStatsModal');
        if (modal) modal.classList.add('active');
    }

    function closeClearStatsModal() {
        const modal = document.getElementById('clearStatsModal');
        if (modal) modal.classList.remove('active');
    }

    async function clearStatistics() {
        const button = document.getElementById('confirmClearStatsBtn');
        const previousText = button?.textContent;

        try {
            if (button) {
                button.disabled = true;
                button.textContent = 'Czyszczenie...';
            }

            const response = await fetch(`${SERVER_URL}/api/admin/statistics`, {
                method: 'DELETE',
            });
            const payload = await response.json().catch(() => ({}));
            if (!response.ok) {
                throw new Error(payload.error || 'Failed to clear statistics');
            }

            closeClearStatsModal();
            showNotification('Statystyki zostały wyczyszczone');
            await loadStatistics();
        } catch (error) {
            console.error('Error clearing statistics:', error);
            showNotification('Błąd czyszczenia statystyk', 'error');
        } finally {
            if (button) {
                button.disabled = false;
                button.textContent = previousText || 'Wyczyść statystyki';
            }
        }
    }

    function destroyChart(id) {
        if (statsCharts[id]) {
            statsCharts[id].destroy();
            delete statsCharts[id];
        }
    }

    const CHART_COLORS = [
        '#3b82f6',
        '#ef4444',
        '#10b981',
        '#f59e0b',
        '#8b5cf6',
        '#ec4899',
        '#06b6d4',
        '#84cc16',
        '#f97316',
        '#6366f1',
        '#14b8a6',
        '#e11d48',
        '#a855f7',
        '#22c55e',
        '#eab308',
        '#0ea5e9',
        '#d946ef',
        '#f43f5e',
        '#64748b',
        '#059669',
    ];

    function renderStatisticsCards(data) {
        const el = (id) => document.getElementById(id);

        const filteredCompaniesByOrders = filterCompaniesOrFallback(data.topCompaniesByOrders);
        const filteredCompaniesByQty = filterCompaniesOrFallback(data.topCompaniesByQty);

        if (el('statTotalOrders'))
            el('statTotalOrders').textContent = (data.totalOrders || 0).toLocaleString('pl-PL');
        if (el('statTotalProducts'))
            el('statTotalProducts').textContent =
                (data.totalProducts || 0).toLocaleString('pl-PL') + ' szt.';
        if (el('statUniqueCompanies'))
            el('statUniqueCompanies').textContent = filteredCompaniesByOrders.length;

        // Top company by order count
        if (filteredCompaniesByOrders.length > 0) {
            const top = filteredCompaniesByOrders[0];
            if (el('statTopCompany')) el('statTopCompany').textContent = top.name;
            if (el('statTopCompanyDetail'))
                el('statTopCompanyDetail').textContent = `${top.orderCount} zamówień`;
        }

        // Top company by quantity
        if (filteredCompaniesByQty.length > 0) {
            const top = filteredCompaniesByQty[0];
            if (el('statTopCompanyQty')) el('statTopCompanyQty').textContent = top.name;
            if (el('statTopCompanyQtyDetail'))
                el('statTopCompanyQtyDetail').textContent =
                    `${top.totalQty.toLocaleString('pl-PL')} szt.`;
        }

        // Top product (no filtering needed)
        if (data.topProducts && data.topProducts.length > 0) {
            const top = data.topProducts[0];
            if (el('statTopProduct')) el('statTopProduct').textContent = `${top.model}`;
            if (el('statTopProductDetail'))
                el('statTopProductDetail').textContent =
                    `SKU: ${top.sku} | ${top.totalQty.toLocaleString('pl-PL')} szt.`;
        }

        // Average completion time (no filtering needed)
        if (el('statAvgTime')) {
            el('statAvgTime').textContent =
                data.avgCompletionDays > 0 ? `${data.avgCompletionDays} dni` : 'Brak danych';
        }

        // Filter to last 12 months only
        const now = new Date();
        const twelveMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 11, 1);
        const recentMonthlyData = (data.monthlyData || []).filter((d) => {
            const [year, month] = d.month.split('-').map(Number);
            const dataDate = new Date(year, month - 1, 1);
            return dataDate >= twelveMonthsAgo;
        });

        // Trend analysis - based on product quantity (last 12 months only)
        if (recentMonthlyData.length >= 2) {
            const recent = recentMonthlyData.slice(-3);
            const older = recentMonthlyData.slice(-6, -3);
            const recentAvg =
                recent.reduce((s, d) => s + (d.productQty || 0), 0) / Math.max(recent.length, 1);
            const olderAvg =
                older.length > 0
                    ? older.reduce((s, d) => s + (d.productQty || 0), 0) / older.length
                    : recentAvg;
            const totalAvg =
                recentMonthlyData.reduce((s, d) => s + (d.productQty || 0), 0) /
                recentMonthlyData.length;
            const change = olderAvg > 0 ? Math.round(((recentAvg - olderAvg) / olderAvg) * 100) : 0;

            if (el('statTrend')) {
                el('statTrend').textContent = change >= 0 ? `📈 +${change}%` : `📉 ${change}%`;
                el('statTrend').style.color = change >= 0 ? '#10b981' : '#ef4444';
            }
            if (el('statTrendDetail')) {
                const diff = Math.round(recentAvg - totalAvg);
                el('statTrendDetail').textContent =
                    diff >= 0
                        ? `+${diff} szt. powyżej średniej (${Math.round(totalAvg)} szt./mies.)`
                        : `${diff} szt. poniżej średniej (${Math.round(totalAvg)} szt./mies.)`;
            }
        }
    }

    function renderStatisticsCharts(data) {
        const filteredCompaniesByOrders = filterCompaniesOrFallback(data.topCompaniesByOrders);
        const filteredCompaniesByQty = filterCompaniesOrFallback(data.topCompaniesByQty);
        const filteredSeasonality = filterCompaniesOrFallback(data.companySeasonality);

        // 1. Company Orders Pie Chart
        destroyChart('companyOrdersChart');
        const topCompanies = filteredCompaniesByOrders.slice(0, 12);
        const othersOrders = filteredCompaniesByOrders
            .slice(12)
            .reduce((s, c) => s + c.orderCount, 0);
        const companyLabels = topCompanies.map((c) => c.name);
        const companyValues = topCompanies.map((c) => c.orderCount);
        if (othersOrders > 0) {
            companyLabels.push('Pozostałe');
            companyValues.push(othersOrders);
        }

        const ctx1 = document.getElementById('companyOrdersChart');
        if (ctx1) {
            statsCharts['companyOrdersChart'] = new Chart(ctx1, {
                type: 'doughnut',
                data: {
                    labels: companyLabels,
                    datasets: [
                        {
                            data: companyValues,
                            backgroundColor: CHART_COLORS.slice(0, companyLabels.length),
                            borderWidth: 2,
                            borderColor: '#fff',
                        },
                    ],
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: {
                        legend: { position: 'right', labels: { font: { size: 11 }, padding: 8 } },
                        tooltip: {
                            callbacks: { label: (ctx) => `${ctx.label}: ${ctx.raw} zamówień` },
                        },
                    },
                },
            });
        }

        // 2. Company Quantity Bar Chart
        destroyChart('companyQtyChart');
        const topQtyCompanies = filteredCompaniesByQty.slice(0, 15);
        const ctx2 = document.getElementById('companyQtyChart');
        if (ctx2) {
            statsCharts['companyQtyChart'] = new Chart(ctx2, {
                type: 'bar',
                data: {
                    labels: topQtyCompanies.map((c) => c.name),
                    datasets: [
                        {
                            label: 'Ilość produktów (szt.)',
                            data: topQtyCompanies.map((c) => c.totalQty),
                            backgroundColor: CHART_COLORS.slice(0, topQtyCompanies.length).map(
                                (c) => c + 'CC',
                            ),
                            borderColor: CHART_COLORS.slice(0, topQtyCompanies.length),
                            borderWidth: 1,
                            borderRadius: 4,
                        },
                    ],
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    indexAxis: 'y',
                    plugins: { legend: { display: false } },
                    scales: {
                        x: { ticks: { font: { size: 10 } }, grid: { color: '#f1f5f9' } },
                        y: { ticks: { font: { size: 10 } } },
                    },
                },
            });
        }

        // 3. Top Products Horizontal Bar Chart
        destroyChart('topProductsChart');
        const ctx3 = document.getElementById('topProductsChart');
        if (ctx3 && data.topProducts.length > 0) {
            const productLabels = data.topProducts.map(
                (p) => `${p.model.substring(0, 35)} (${p.sku})`,
            );
            const productValues = data.topProducts.map((p) => p.totalQty);
            const maxQty = Math.max(...productValues);

            statsCharts['topProductsChart'] = new Chart(ctx3, {
                type: 'bar',
                data: {
                    labels: productLabels,
                    datasets: [
                        {
                            label: 'Ilość (szt.)',
                            data: productValues,
                            backgroundColor: productValues.map((v) => {
                                const ratio = v / maxQty;
                                if (ratio > 0.75) return '#ef4444CC';
                                if (ratio > 0.5) return '#f59e0bCC';
                                if (ratio > 0.25) return '#3b82f6CC';
                                return '#10b981CC';
                            }),
                            borderRadius: 3,
                            borderSkipped: false,
                        },
                    ],
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    indexAxis: 'y',
                    plugins: {
                        legend: { display: false },
                        tooltip: {
                            callbacks: {
                                label: (ctx) => `${ctx.raw.toLocaleString('pl-PL')} szt.`,
                            },
                        },
                    },
                    scales: {
                        x: { ticks: { font: { size: 10 } }, grid: { color: '#f1f5f9' } },
                        y: { ticks: { font: { size: 9 }, autoSkip: false } },
                    },
                },
            });
        }

        // 4. Production Trend Line Chart with Average - based on product quantity (last 12 months)
        destroyChart('trendChart');
        const ctx4 = document.getElementById('trendChart');
        if (ctx4 && data.monthlyData && data.monthlyData.length > 0) {
            // Filter to last 12 months
            const now = new Date();
            const twelveMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 11, 1);
            const recentData = data.monthlyData.filter((d) => {
                const [year, month] = d.month.split('-').map(Number);
                const dataDate = new Date(year, month - 1, 1);
                return dataDate >= twelveMonthsAgo;
            });

            const trendLabels = recentData.map((d) => {
                const [year, month] = d.month.split('-');
                const monthNames = [
                    'Sty',
                    'Lut',
                    'Mar',
                    'Kwi',
                    'Maj',
                    'Cze',
                    'Lip',
                    'Sie',
                    'Wrz',
                    'Paź',
                    'Lis',
                    'Gru',
                ];
                return `${monthNames[parseInt(month) - 1]} ${year}`;
            });
            const trendValues = recentData.map((d) => d.productQty || 0);
            const avgValue = trendValues.reduce((a, b) => a + b, 0) / trendValues.length;

            statsCharts['trendChart'] = new Chart(ctx4, {
                type: 'line',
                data: {
                    labels: trendLabels,
                    datasets: [
                        {
                            label: 'Produkty (szt.)',
                            data: trendValues,
                            borderColor: '#3b82f6',
                            backgroundColor: '#3b82f620',
                            fill: true,
                            tension: 0.3,
                            borderWidth: 2,
                            pointRadius: 3,
                            pointBackgroundColor: '#3b82f6',
                        },
                        {
                            label: `Średnia (${avgValue.toFixed(1)} szt./mies.)`,
                            data: Array(trendLabels.length).fill(avgValue),
                            borderColor: '#ef4444',
                            borderDash: [5, 5],
                            borderWidth: 2,
                            pointRadius: 0,
                            fill: false,
                        },
                    ],
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: { legend: { labels: { font: { size: 11 } } } },
                    scales: {
                        x: { ticks: { font: { size: 10 }, maxRotation: 45 } },
                        y: {
                            beginAtZero: true,
                            ticks: { font: { size: 10 } },
                            grid: { color: '#f1f5f9' },
                        },
                    },
                },
            });
        }

        // 5. Monthly Distribution Bar Chart (last 12 months)
        destroyChart('monthlyChart');
        const ctx5 = document.getElementById('monthlyChart');
        if (ctx5 && data.monthlyData.length > 0) {
            // Filter to last 12 months
            const now = new Date();
            const twelveMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 11, 1);
            const recentData = data.monthlyData.filter((d) => {
                const [year, month] = d.month.split('-').map(Number);
                const dataDate = new Date(year, month - 1, 1);
                return dataDate >= twelveMonthsAgo;
            });

            const monthLabels = recentData.map((d) => {
                const [year, month] = d.month.split('-');
                const monthNames = [
                    'Sty',
                    'Lut',
                    'Mar',
                    'Kwi',
                    'Maj',
                    'Cze',
                    'Lip',
                    'Sie',
                    'Wrz',
                    'Paź',
                    'Lis',
                    'Gru',
                ];
                return `${monthNames[parseInt(month) - 1]} ${year}`;
            });

            statsCharts['monthlyChart'] = new Chart(ctx5, {
                type: 'bar',
                data: {
                    labels: monthLabels,
                    datasets: [
                        {
                            label: 'Zamówienia',
                            data: recentData.map((d) => d.orderCount),
                            backgroundColor: '#3b82f6CC',
                            borderRadius: 4,
                            yAxisID: 'y',
                        },
                        {
                            label: 'Produkty (szt.)',
                            data: recentData.map((d) => d.productQty),
                            backgroundColor: '#10b98160',
                            borderRadius: 4,
                            yAxisID: 'y1',
                        },
                    ],
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: { legend: { labels: { font: { size: 11 } } } },
                    scales: {
                        x: { ticks: { font: { size: 10 }, maxRotation: 45 } },
                        y: {
                            beginAtZero: true,
                            position: 'left',
                            title: { display: true, text: 'Zamówienia' },
                            grid: { color: '#f1f5f9' },
                        },
                        y1: {
                            beginAtZero: true,
                            position: 'right',
                            title: { display: true, text: 'Produkty (szt.)' },
                            grid: { drawOnChartArea: false },
                        },
                    },
                },
            });
        }

        // 6. Completed Products by Full Week
        destroyChart('weeklyCompletedProductsChart');
        const ctxWeekly = document.getElementById('weeklyCompletedProductsChart');
        const weeklyCompletedProducts = data.weeklyCompletedProducts || [];
        if (ctxWeekly && weeklyCompletedProducts.length > 0) {
            const recentWeeks = weeklyCompletedProducts.slice(-26);
            statsCharts['weeklyCompletedProductsChart'] = new Chart(ctxWeekly, {
                type: 'bar',
                data: {
                    labels: recentWeeks.map((week) => week.label || week.week),
                    datasets: [
                        {
                            label: 'Hurt',
                            data: recentWeeks.map((week) => week.wholesaleQty || 0),
                            backgroundColor: '#2563ebCC',
                            borderRadius: 4,
                            stack: 'completed',
                        },
                        {
                            label: 'Braki',
                            data: recentWeeks.map((week) => week.shortagesQty || 0),
                            backgroundColor: '#f59e0bCC',
                            borderRadius: 4,
                            stack: 'completed',
                        },
                    ],
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: {
                        legend: { labels: { font: { size: 11 } } },
                        tooltip: {
                            callbacks: {
                                footer: (items) => {
                                    const index = items[0]?.dataIndex ?? -1;
                                    const week = recentWeeks[index];
                                    return week
                                        ? `Razem: ${(week.totalQty || 0).toLocaleString('pl-PL')} szt.`
                                        : '';
                                },
                            },
                        },
                    },
                    scales: {
                        x: {
                            stacked: true,
                            ticks: { font: { size: 10 }, maxRotation: 45 },
                        },
                        y: {
                            stacked: true,
                            beginAtZero: true,
                            title: { display: true, text: 'Wykonane produkty (szt.)' },
                            grid: { color: '#f1f5f9' },
                        },
                    },
                },
            });
        }

        // 7. Seasonality Chart - Companies by month
        destroyChart('seasonalityChart');
        const ctx6 = document.getElementById('seasonalityChart');
        if (ctx6 && filteredSeasonality.length > 0) {
            const monthNames = [
                'Sty',
                'Lut',
                'Mar',
                'Kwi',
                'Maj',
                'Cze',
                'Lip',
                'Sie',
                'Wrz',
                'Paź',
                'Lis',
                'Gru',
            ];
            const topSeasonCompanies = filteredSeasonality.slice(0, 10);
            const datasets = topSeasonCompanies.map((company, idx) => {
                const monthCounts = Array(12).fill(0);
                company.dates.forEach((dateStr) => {
                    const month = new Date(dateStr).getMonth();
                    if (!isNaN(month)) monthCounts[month]++;
                });
                return {
                    label: company.name,
                    data: monthCounts,
                    backgroundColor: CHART_COLORS[idx % CHART_COLORS.length] + '99',
                    borderColor: CHART_COLORS[idx % CHART_COLORS.length],
                    borderWidth: 1,
                    borderRadius: 2,
                };
            });

            statsCharts['seasonalityChart'] = new Chart(ctx6, {
                type: 'bar',
                data: { labels: monthNames, datasets },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: {
                        legend: { position: 'top', labels: { font: { size: 10 }, padding: 8 } },
                    },
                    scales: {
                        x: { stacked: true, ticks: { font: { size: 11 } } },
                        y: {
                            stacked: true,
                            beginAtZero: true,
                            title: { display: true, text: 'Liczba zamówień' },
                            grid: { color: '#f1f5f9' },
                        },
                    },
                },
            });
        }
    }

    // REPORTS/TICKETS MANAGEMENT
    // Department Colors Configuration - Easy to edit
    const DEPARTMENT_COLORS = {
        Progi: {
            primary: '#2563eb', // Blue
            light: '#dbeafe',
            dark: '#1e40af',
            gradient: 'linear-gradient(135deg, #2563eb, #1d4ed8)',
        },
        Inne: {
            primary: '#6b7280', // Gray
            light: '#f3f4f6',
            dark: '#374151',
            gradient: 'linear-gradient(135deg, #6b7280, #4b5563)',
        },
    };
    let adminTicketStatuses = [];

    function normalizeAdminStatusClass(status) {
        return String(status || '')
            .toLowerCase()
            .replace(/\s/g, '')
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '');
    }

    async function loadAdminTicketStatuses() {
        try {
            const response = await fetch(`${SERVER_URL}/api/tickets/statuses`);
            if (response.ok) {
                const statuses = await response.json();
                if (Array.isArray(statuses) && statuses.length) adminTicketStatuses = statuses;
            }
        } catch (error) {
            console.error('Error loading ticket statuses:', error);
        }
    }

    function getAdminCloseTicketStatusCode() {
        const terminalStatuses = adminTicketStatuses.filter((status) => status.isTerminal);
        return terminalStatuses.at(-1)?.code || null;
    }

    let currentTicketId = null;

    // Admin Ticket Notification System
    function getAdminTicketNotificationState() {
        return JSON.parse(localStorage.getItem('admin_ticket_notifications') || '{}');
    }

    function saveAdminTicketNotificationState(state) {
        localStorage.setItem('admin_ticket_notifications', JSON.stringify(state));
    }

    function calculateTicketUnreadCounts(tickets) {
        const state = getAdminTicketNotificationState();
        let stateChanged = false;
        let totalUnread = 0;

        tickets.forEach((ticket) => {
            // Initialize if not seen before
            if (!state[ticket.id]) {
                state[ticket.id] = {
                    lastSeenMsgCount: ticket.messages.length,
                    lastSeenStatus: ticket.status,
                };
                stateChanged = true;
                ticket.unreadCount = 0;
            } else {
                const stored = state[ticket.id];
                let unread = 0;

                // Count new messages since last seen
                if (ticket.messages.length > stored.lastSeenMsgCount) {
                    unread += ticket.messages.length - stored.lastSeenMsgCount;
                }

                // Count status change as notification
                if (ticket.status !== stored.lastSeenStatus) {
                    unread++;
                }

                ticket.unreadCount = unread;
                totalUnread += unread;
            }
        });

        if (stateChanged) {
            saveAdminTicketNotificationState(state);
        }

        return totalUnread;
    }

    function markTicketAsReadAdmin(ticketId, ticket) {
        const state = getAdminTicketNotificationState();
        state[ticketId] = {
            lastSeenMsgCount: ticket.messages.length,
            lastSeenStatus: ticket.status,
        };
        saveAdminTicketNotificationState(state);
    }

    window.loadReports = loadReports; // Export for real-time updates
    async function loadReports() {
        const list = document.getElementById('reportsList');
        if (!list) return;

        list.innerHTML = '<div class="loading">Ładowanie zgłoszeń...</div>';

        try {
            await loadAdminTicketStatuses();
            const ticketsResponse = await fetch(`${SERVER_URL}/api/tickets`);
            const tickets = ticketsResponse.ok ? await ticketsResponse.json() : [];

            calculateTicketUnreadCounts(tickets);
            tickets.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
            renderTicketsByDepartment(tickets, list);
        } catch (error) {
            console.error('Error loading reports:', error);
            list.innerHTML = '<div class="error">Błąd podczas ładowania zgłoszeń</div>';
        }
    }
    function renderTicketsByDepartment(tickets, container) {
        if (!tickets || tickets.length === 0) {
            container.innerHTML = '<div class="empty-state">Brak zgłoszeń do wyświetlenia</div>';
            return;
        }

        // Group tickets by department
        const groupedTickets = {};
        tickets.forEach((ticket) => {
            const dept = ticket.department || 'Inne';
            if (!groupedTickets[dept]) {
                groupedTickets[dept] = [];
            }
            groupedTickets[dept].push(ticket);
        });

        // Render each department section
        let html = '<div class="tickets-dashboard">';

        // Stats summary
        html += `
        <div class="tickets-stats" style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 1.5rem; margin-bottom: 2rem;">
            <div class="stat-card" style="background: linear-gradient(135deg, #6366f1, #4f46e5);">
                <div class="stat-number">${tickets.length}</div>
                <div class="stat-label">Wszystkie zgłoszenia</div>
            </div>
            <div class="stat-card" style="background: linear-gradient(135deg, #3b82f6, #2563eb);">
                <div class="stat-number">${(groupedTickets['Progi'] || []).length}</div>
                <div class="stat-label">Progi</div>
            </div>
        </div>
    `;

        // Department tables
        Object.entries(groupedTickets).forEach(([dept, deptTickets]) => {
            const headerGradient = DEPARTMENT_COLORS[dept]
                ? DEPARTMENT_COLORS[dept].gradient
                : 'linear-gradient(135deg, #64748b, #475569)';

            html += `
            <div class="department-tickets-section" style="margin-bottom: 2rem; background: white; border-radius: 16px; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.05); overflow: hidden;">
                <div class="department-header" style="background: ${headerGradient}; color: white; padding: 1.25rem 1.5rem; display: flex; justify-content: space-between; align-items: center;">
                    <h3 style="margin: 0; font-size: 1.1rem; font-weight: 700; display: flex; align-items: center; gap: 0.5rem;">
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
                            <path d="M19 3H4.99c-1.11 0-1.98.9-1.98 2L3 19c0 1.1.88 2 1.99 2H19c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm0 12h-4c0 1.66-1.35 3-3 3s-3-1.34-3-3H4.99V5H19v10z"/>
                        </svg>
                        ${dept}
                    </h3>
                    <span style="background: rgba(255,255,255,0.2); padding: 0.25rem 0.75rem; border-radius: 99px; font-size: 0.85rem; font-weight: 600;">
                        ${deptTickets.length} zgłoszeń
                    </span>
                </div>
                <div class="tickets-table-container">
                    <table class="stats-table">
                        <thead>
                            <tr>
                                <th>Temat</th>
                                <th>Autor</th>
                                <th>Status</th>
                                <th>Wiadomości</th>
                                <th>Data</th>
                                <th style="text-align: right;">Akcje</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${deptTickets
                                .map((ticket) => {
                                    const hasUnread = ticket.unreadCount > 0;
                                    const statusClass = normalizeAdminStatusClass(ticket.status);
                                    const rowStyle = hasUnread ? 'background-color: #fef2f2;' : '';

                                    return `
                                    <tr class="${hasUnread ? 'unread-row' : ''}" style="${rowStyle}">
                                        <td style="font-weight: 500;">
                                            <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
                                                ${escapeHtmlAdmin(ticket.title)}
                                                ${
                                                    hasUnread
                                                        ? `
                                                    <span style="background: #ef4444; color: white; font-size: 0.65rem; padding: 2px 6px; border-radius: 4px; font-weight: 700; animation: pulse 2s infinite;">
                                                        ${ticket.unreadCount} nowe
                                                    </span>
                                                `
                                                        : ''
                                                }
                                            </div>
                                        </td>
                                        <td>
                                            <div style="display: flex; flex-direction: column;">
                                                <span style="font-weight: 500;">${escapeHtmlAdmin(ticket.createdBy)}</span>
                                            </div>
                                        </td>
                                        <td>
                                            <span class="status-badge ${statusClass}">
                                                ${escapeHtmlAdmin(ticket.status || 'otwarte')}
                                            </span>
                                        </td>
                                        <td style="color: var(--text-secondary);">
                                            <div style="display: flex; align-items: center; gap: 6px;">
                                                <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" style="opacity: 0.6;">
                                                    <path d="M20 2H4c-1.1 0-1.99.9-1.99 2L2 22l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zm-2 12H6v-2h12v2zm0-3H6V9h12v2zm0-3H6V6h12v2z"/>
                                                </svg>
                                                ${ticket.messages ? ticket.messages.length : 0}
                                            </div>
                                        </td>
                                        <td style="color: var(--text-secondary); font-size: 0.9rem;">
                                            ${new Date(ticket.createdAt).toLocaleString('pl-PL', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
                                        </td>
                                        <td style="text-align: right;">
                                            <button class="btn btn-sm btn-primary" onclick="openTicketModal('${ticket.id}')">
                                                Podgląd
                                            </button>
                                            <button class="btn btn-sm btn-danger" onclick="deleteTicket('${ticket.id}')" style="margin-left: 5px;">
                                                Usuń
                                            </button>
                                        </td>
                                    </tr>
                                `;
                                })
                                .join('')}
                        </tbody>
                    </table>
                </div>
            </div>
        `;
        });

        html += '</div>';

        // Add CSS for pulse animation if needed
        if (!document.getElementById('tickets-dashboard-styles')) {
            const style = document.createElement('style');
            style.id = 'tickets-dashboard-styles';
            style.textContent = `
            @keyframes pulse {
                0% { opacity: 1; }
                50% { opacity: 0.7; }
                100% { opacity: 1; }
            }
        `;
            document.head.appendChild(style);
        }

        container.innerHTML = html;
    }

    function getStatusStyle(status) {
        const config = adminTicketStatuses.find(
            (item) => item.code === status || item.label === status,
        );
        if (!config?.color) return 'background: #f3f4f6; color: #374151;';
        return `background: ${config.color}1a; color: ${config.color};`;
    }
    async function openTicketModal(ticketId) {
        currentTicketId = ticketId;

        try {
            const response = await fetch(`${SERVER_URL}/api/tickets`);
            const tickets = response.ok ? await response.json() : [];
            const ticket = tickets.find((item) => item.id === ticketId);

            if (!ticket) {
                showNotification('Zgłoszenie nie znalezione', 'error');
                return;
            }

            markTicketAsReadAdmin(ticketId, ticket);
            loadReports();

            const modal = document.getElementById('ticketDetailsModal');
            if (!modal) {
                console.error('Modal ticketDetailsModal not found');
                return;
            }

            document.getElementById('modalTicketTitle').textContent =
                `Szczegóły zgłoszenia #${ticket.id}`;

            const statusSelect = document.getElementById('modalTicketStatus');
            if (statusSelect) {
                statusSelect.innerHTML = adminTicketStatuses
                    .map(
                        (status) =>
                            `<option value="${escapeHtmlAdmin(status.code)}">${escapeHtmlAdmin(status.label || status.code)}</option>`,
                    )
                    .join('');
                statusSelect.value = ticket.status;
                statusSelect.disabled = false;
                statusSelect.style.opacity = '1';
                statusSelect.title = '';
            }

            const infoDiv = document.getElementById('modalTicketInfo');
            if (infoDiv) {
                infoDiv.innerHTML = `
                    <strong>Dział:</strong> ${escapeHtmlAdmin(ticket.department || 'Inne')} | 
                    <strong>Od:</strong> ${escapeHtmlAdmin(ticket.createdBy || 'Nieznany')} | 
                    <strong>Data:</strong> ${new Date(ticket.createdAt).toLocaleString()}
                `;
            }

            const chatContainer = document.getElementById('modalTicketChat');
            chatContainer.innerHTML = (ticket.messages || [])
                .map((msg) => {
                    const userLabel = msg.isAdmin
                        ? 'Admin'
                        : escapeHtmlAdmin(msg.sender || ticket.createdBy);
                    return `
                <div class="message ${msg.isAdmin ? 'admin' : 'user'}" style="
                    align-self: ${msg.isAdmin ? 'flex-end' : 'flex-start'};
                    background: ${msg.isAdmin ? 'var(--primary-color)' : '#f1f5f9'};
                    color: ${msg.isAdmin ? 'white' : 'var(--text-primary)'};
                    padding: 0.75rem 1rem;
                    border-radius: 12px;
                    margin-bottom: 0.5rem;
                    max-width: 80%;
                    box-shadow: 0 1px 2px rgba(0,0,0,0.05);
                ">
                    <div style="font-size: 0.8rem; margin-bottom: 0.25rem; opacity: 0.8;">
                        ${userLabel} - ${new Date(msg.timestamp).toLocaleTimeString()}
                    </div>
                    <div>${escapeHtmlAdmin(msg.text)}</div>
                </div>
            `;
                })
                .join('');

            const replyTextarea = document.getElementById('modalTicketReply');
            if (replyTextarea) {
                replyTextarea.placeholder = 'Napisz odpowiedź...';
                replyTextarea.disabled = false;
            }

            modal.classList.add('active');

            setTimeout(() => {
                chatContainer.scrollTop = chatContainer.scrollHeight;
            }, 100);
        } catch (error) {
            console.error('Error opening ticket modal:', error);
            showNotification('Błąd podczas ładowania szczegółów zgłoszenia', 'error');
        }
    }
    window.openTicketModal = openTicketModal;

    function closeTicketDetailModal() {
        currentTicketId = null;
        const modal = document.getElementById('ticketDetailsModal');
        if (modal) modal.classList.remove('active');
    }

    let isSendingReply = false;
    async function sendAdminReply(ticketId) {
        if (isSendingReply) return;
        isSendingReply = true;

        const input = document.getElementById('modalTicketReply');
        const text = input.value.trim();
        if (!text) {
            isSendingReply = false;
            return;
        }

        try {
            await fetch(`${SERVER_URL}/api/tickets/${ticketId}/messages`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ text }),
            });

            input.value = '';
            openTicketModal(ticketId);
            loadReports();
            showNotification('Odpowiedź wysłana', 'success');
        } catch (error) {
            console.error('Error sending reply:', error);
            showNotification('Błąd podczas wysyłania odpowiedzi', 'error');
        } finally {
            isSendingReply = false;
        }
    }
    async function updateTicketStatus(ticketId, status) {
        try {
            await fetch(`${SERVER_URL}/api/tickets/${ticketId}/status`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ status }),
            });

            if (status === getAdminCloseTicketStatusCode()) {
                closeTicketDetailModal();
            }

            loadReports();
            showNotification(`Status zmieniony na: ${status}`, 'success');
        } catch (error) {
            console.error('Error updating status:', error);
            showNotification('Błąd podczas zmiany statusu', 'error');
        }
    }
    async function closeTicketAdmin(ticketId) {
        if (!(await confirm('Czy na pewno chcesz zamknąć i usunąć to zgłoszenie?'))) return;

        try {
            const closeStatus = getAdminCloseTicketStatusCode();
            if (!closeStatus)
                throw new Error('Nie udało się załadować statusu zamknięcia zgłoszenia');

            await fetch(`${SERVER_URL}/api/tickets/${ticketId}/status`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ status: closeStatus }),
            });

            loadReports(); // Refresh list
            showNotification('Zgłoszenie zostało zamknięte', 'success');
        } catch (error) {
            console.error('Error closing ticket:', error);
            showNotification('Błąd podczas zamykania zgłoszenia', 'error');
        }
    }

    function escapeHtmlAdmin(text) {
        if (!text) return '';
        return String(text)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    }

    function escapeJsString(value) {
        return String(value || '')
            .replace(/\\/g, '\\\\')
            .replace(/'/g, "\\'")
            .replace(/\r?\n/g, ' ');
    }

    function renderReports(reports) {
        // Legacy function - redirects to new system
        loadReports();
    }

    // NICKNAMES MANAGEMENT - Placeholder for now
    async function loadNicknames() {
        const list = document.getElementById('nicknamesList');
        if (!list) return;

        list.innerHTML = '<div class="loading">Ładowanie użytkowników...</div>';

        try {
            const response = await fetch(`${SERVER_URL}/admin/ip-nick-list`);
            if (!response.ok) throw new Error('Failed to load nicknames');

            const users = await response.json();
            renderNicknames(users);
            updateNicknameStats(users);
        } catch (error) {
            console.error('Error loading nicknames:', error);
            list.innerHTML = '<div class="error">Błąd podczas ładowania użytkowników</div>';
            showNotification('Błąd podczas ładowania użytkowników', 'error');
        }
    }

    // Show connected IPs in console
    async function showConnectedIps() {
        const consoleSection = document.getElementById('ipConsoleSection');
        const consoleOutput = document.getElementById('ipConsoleOutput');

        if (!consoleSection || !consoleOutput) return;

        consoleSection.style.display = 'block';
        consoleOutput.textContent = '⏳ Pobieranie informacji o połączeniach...\n';

        try {
            const response = await fetch(`${SERVER_URL}/admin/connected-ips`);
            if (!response.ok) throw new Error('Failed to fetch connected IPs');

            const data = await response.json();

            let output = `════════════════════════════════════════════════════\n`;
            output += `  📡 POŁĄCZONE IP Z SERWEREM\n`;
            output += `  Czas: ${new Date().toLocaleString('pl-PL')}\n`;
            output += `════════════════════════════════════════════════════\n\n`;

            output += `📊 STATYSTYKI:\n`;
            output += `  • Socket.IO:  ${data.socketIO.count} połączeń\n`;
            output += `  • Razem:      ${data.total} unikalnych IP\n\n`;

            if (data.socketIO.ips && data.socketIO.ips.length > 0) {
                output += `🔵 SOCKET.IO (nowy czat):\n`;
                data.socketIO.ips.forEach((ip, i) => {
                    const nick =
                        data.socketIO.identities && data.socketIO.identities[i]
                            ? data.socketIO.identities[i]
                            : 'brak nicka';
                    output += `  ${i + 1}. ${ip} → ${nick}\n`;
                });
                output += `\n`;
            }

            if (data.allIps && data.allIps.length > 0) {
                output += `📋 WSZYSTKIE UNIKALNE IP:\n`;
                data.allIps.forEach((ip, i) => {
                    output += `  ${i + 1}. ${ip}\n`;
                });
            } else {
                output += `⚠️ Brak aktywnych połączeń.\n`;
            }

            output += `\n════════════════════════════════════════════════════\n`;

            consoleOutput.textContent = output;
        } catch (error) {
            console.error('Error fetching connected IPs:', error);
            consoleOutput.textContent = `❌ Błąd podczas pobierania danych:\n${error.message}\n\nUpewnij się, że endpoint /admin/connected-ips jest dostępny na serwerze.`;
        }
    }

    // Make function globally available
    window.showConnectedIps = showConnectedIps;

    function renderNicknames(users) {
        const list = document.getElementById('nicknamesList');
        if (!users || users.length === 0) {
            list.innerHTML = '<div class="empty-state">Brak użytkowników do wyświetlenia</div>';
            return;
        }

        const departmentFilter = document.getElementById('departmentFilter').value;
        const filteredUsers = departmentFilter
            ? users.filter((user) => user.department === departmentFilter)
            : users;

        list.innerHTML = filteredUsers
            .map(
                (user) => `
        <div class="nickname-card">
            <div class="nickname-header">
                <div class="nickname-info">
                    <h3><span class="nickname-name">${user.nick || 'Brak nickname'}</span>${user.department ? ` (${user.department})` : ''}</h3>
                    <div class="user-details">
                        <span>IP: ${user.ip}</span>
                        <span>Dział: ${user.department || 'Nieprzypisany'}</span>
                        <span>Nazwa: ${user.realName || 'Nieznana'}</span>
                    </div>
                </div>
                <div class="nickname-actions">
                    <span class="nickname-status ${user.active ? 'active' : 'inactive'}">${user.active ? 'Online' : 'Offline'}</span>
                    <button class="btn btn-sm btn-primary" onclick="editNickname('${user.ip}', '${user.nick || ''}', '${user.department || ''}', '${user.realName || ''}')">Edytuj</button>
                    ${user.nick ? `<button class="btn btn-sm btn-danger" onclick="removeNickname('${user.ip}')">Usuń</button>` : ''}
                </div>
            </div>
        </div>
    `,
            )
            .join('');
    }

    function updateNicknameStats(users) {
        const total = users.length;
        const pending = users.filter((u) => u.status === 'pending').length;
        const banned = users.filter((u) => u.status === 'banned').length;

        document.getElementById('totalUsersCount').textContent = total;
        document.getElementById('pendingApprovalsCount').textContent = pending;
        document.getElementById('bannedUsersCount').textContent = banned;
    }

    function getNicknameStatusText(status) {
        const statusMap = {
            approved: 'Zatwierdzony',
            pending: 'Oczekuje',
            banned: 'Zbanowany',
        };
        return statusMap[status] || status;
    }

    // MODALS MANAGEMENT
    function initializeModals() {
        const departmentSelect = document.getElementById('productDepartment');
        if (departmentSelect) {
            departmentSelect.addEventListener('change', (e) => {
                updateLaserFieldVisibility();
                loadEmployeesForDepartment(e.target.value);
            });

            // Load initial employees for default department
            loadEmployeesForDepartment(currentDepartment);
        }

        // Initialize laser field visibility
        updateLaserFieldVisibility();

        // Product modal
        const addProductBtn = document.getElementById('addProductBtn');
        if (addProductBtn) {
            addProductBtn.addEventListener('click', () => {
                openProductModal();
            });
        }

        // Report modal
        const newReportBtn = document.getElementById('newReportBtn');
        if (newReportBtn) {
            newReportBtn.addEventListener('click', () => openReportModal());
        }

        // Search functionality
        const searchBtn = document.getElementById('searchBtn');
        const searchInput = document.getElementById('nicknameSearch');
        const departmentFilter = document.getElementById('departmentFilter');

        if (searchBtn && searchInput) {
            searchBtn.addEventListener('click', () => searchNicknames());
            searchInput.addEventListener('input', () => searchNicknames());
            searchInput.addEventListener('keypress', (e) => {
                if (e.key === 'Enter') searchNicknames();
            });
        }

        if (departmentFilter) {
            departmentFilter.addEventListener('change', () => filterNicknamesByDepartment());
        }

        // Product search
        const productSearch = document.getElementById('productSearch');
        if (productSearch) {
            productSearch.addEventListener('input', () => filterProducts());
        }

        const productDepartmentFilter = document.getElementById('productDepartmentFilter');
        if (productDepartmentFilter) {
            productDepartmentFilter.addEventListener('change', (event) => {
                currentDepartment = event.target.value || currentDepartment;
                const productDepartmentSelect = document.getElementById('productDepartment');
                if (productDepartmentSelect) productDepartmentSelect.value = currentDepartment;
                filterProducts();
            });
        }

        // Form submissions
        initializeForms();
    }

    function initializeProductFilePreviews() {
        const fileInputIds = ['productPhoto', 'productDxf', 'productManufacturingImages'];

        fileInputIds.forEach((inputId) => {
            const input = document.getElementById(inputId);

            if (!input) return;

            input.addEventListener('change', () => {
                renderProductCurrentAssets();
            });
        });
    }

    function initializeForms() {
        // Product form
        const productForm = document.getElementById('productForm');
        if (productForm) {
            productForm.addEventListener('submit', handleProductSubmit);
        }

        // Report form
        const reportForm = document.getElementById('reportForm');
        if (reportForm) {
            reportForm.addEventListener('submit', handleReportSubmit);
        }

        // Nickname form
        const nicknameForm = document.getElementById('nicknameForm');
        if (nicknameForm) {
            nicknameForm.addEventListener('submit', handleNicknameSubmit);
        }
    }

    // Product modal functions
    function openProductModal(editIndex = null) {
        const modal = document.getElementById('productModal');
        const title = document.getElementById('productModalTitle');
        const form = document.getElementById('productForm');
        const codeInput = document.getElementById('productCode');
        const departmentSelect = document.getElementById('productDepartment');

        document.getElementById('productPhoto').value = '';
        document.getElementById('productDxf').value = '';
        document.getElementById('productManufacturingImages').value = '';

        currentProductAssetsSource = null;
        clearProductPreviewObjectUrls();

        if (editIndex !== null) {
            title.textContent = 'Edytuj Produkt';
            const product = productsData[editIndex];
            const productDepartment =
                product.category || product.details?.category || currentDepartment;
            form.dataset.editIndex = String(editIndex);
            if (departmentSelect) departmentSelect.value = productDepartment;
            codeInput.value = getProductCode(product);
            codeInput.readOnly = true;
            document.getElementById('productName').value =
                getProductName(product) === 'Bez nazwy' ? '' : getProductName(product);
            document.getElementById('productDimension').value =
                product['szt.'] || product.details?.['szt.'] || product.Wymiar || '';
            document.getElementById('productWeight').value =
                product.Waga || product.details?.Waga || product.weight || '';
            document.getElementById('productAssignedTo').value =
                product.assignedTo || product.details?.assignedTo || '';
            document.getElementById('productManufacturingText').value =
                product.details?.Wytwarzanie?.text || '';
            renderProductCurrentAssets(product);
        } else {
            title.textContent = 'Dodaj Produkt';
            form.reset();
            form.dataset.editIndex = '';
            codeInput.readOnly = false;
            if (departmentSelect) departmentSelect.value = currentDepartment;
            renderProductCurrentAssets(null);
        }

        loadEmployeesForDepartment(departmentSelect?.value || currentDepartment);

        modal.classList.add('active');
    }

    let currentProductAssetsSource = null;
    let productPreviewObjectUrls = [];

    function clearProductPreviewObjectUrls() {
        productPreviewObjectUrls.forEach((url) => URL.revokeObjectURL(url));
        productPreviewObjectUrls = [];
    }

    function getSelectedFiles(inputId) {
        const input = document.getElementById(inputId);
        return input?.files ? Array.from(input.files) : [];
    }

    function createPreviewUrl(file) {
        const url = URL.createObjectURL(file);
        productPreviewObjectUrls.push(url);
        return url;
    }

    function renderProductCurrentAssets(product = currentProductAssetsSource) {
        const container = document.getElementById('productCurrentAssets');
        if (!container) return;

        currentProductAssetsSource = product;

        clearProductPreviewObjectUrls();

        /* Pliki zapisane już na serwerze */
        const productPhotos = product ? getProductPhotoPaths(product) : [];
        const manufacturingImages = product ? getManufacturingImagePaths(product) : [];
        const dxfFiles = product?.details?.sourceDetails?.dxfFiles || [];

        /* Pliki dopiero wybrane przez użytkownika */
        const selectedProductPhotos = getSelectedFiles('productPhoto');
        const selectedManufacturingImages = getSelectedFiles('productManufacturingImages');
        const selectedDxfFiles = getSelectedFiles('productDxf');

        const hasExistingAssets =
            productPhotos.length > 0 || manufacturingImages.length > 0 || dxfFiles.length > 0;

        const hasSelectedAssets =
            selectedProductPhotos.length > 0 ||
            selectedManufacturingImages.length > 0 ||
            selectedDxfFiles.length > 0;

        if (!hasExistingAssets && !hasSelectedAssets) {
            container.style.display = 'none';
            container.innerHTML = '';
            return;
        }

        const renderAssetSection = (title, bodyHtml) => {
            if (!bodyHtml) return '';

            return `
            <section class="current-assets-group">
                <div class="current-assets-group-title">${escapeHtml(title)}</div>
                ${bodyHtml}
            </section>
        `;
        };

        const renderExistingLinks = (label, paths) => {
            if (!paths.length) return '';

            return `
            <div class="current-assets-list">
                <strong>${label}:</strong>

                ${paths
                    .map(
                        (filePath) => `
                            <a
                                href="${escapeHtml(filePath)}"
                                target="_blank"
                                rel="noopener"
                            >
                                ${escapeHtml(getFilenameFromPath(filePath))}
                            </a>
                        `,
                    )
                    .join('')}
            </div>
        `;
        };

        const renderSelectedFiles = (label, files) => {
            if (!files.length) return '';

            return `
            <div class="current-assets-list selected-assets-list">
                <strong>${label}:</strong>

                ${files
                    .map(
                        (file) => `
                            <span class="selected-asset">
                                <svg
                                    width="14"
                                    height="14"
                                    viewBox="0 0 24 24"
                                    fill="none"
                                    stroke="currentColor"
                                    stroke-width="2"
                                >
                                    <path d="M20 6 9 17l-5-5"></path>
                                </svg>

                                ${escapeHtml(file.name)}
                            </span>
                        `,
                    )
                    .join('')}
            </div>
        `;
        };

        const renderExistingImageCards = (paths, statusLabel) =>
            paths
                .map(
                    (photoPath) => `
                <div class="current-product-photo">
                    <img
                        src="${escapeHtml(photoPath)}"
                        alt="${escapeHtml(getFilenameFromPath(photoPath))}"
                    >

                    <div class="current-product-photo-info">
                        <span class="asset-status asset-status-existing">
                            ${escapeHtml(statusLabel)}
                        </span>

                        <a
                            href="${escapeHtml(photoPath)}"
                            target="_blank"
                            rel="noopener"
                        >
                            ${escapeHtml(getFilenameFromPath(photoPath))}
                        </a>
                    </div>
                </div>
            `,
                )
                .join('');

        const renderSelectedImageCards = (files, statusLabel) =>
            files
                .map((file) => {
                    const previewUrl = createPreviewUrl(file);

                    return `
                <div class="current-product-photo selected-product-photo">
                    <img
                        src="${previewUrl}"
                        alt="${escapeHtml(file.name)}"
                    >

                    <div class="current-product-photo-info">
                        <span class="asset-status asset-status-new">
                            ${escapeHtml(statusLabel)}
                        </span>

                        <span class="selected-photo-name">
                            ${escapeHtml(file.name)}
                        </span>
                    </div>
                </div>
            `;
                })
                .join('');

        const productPhotoHtml = [
            renderExistingImageCards(productPhotos, 'Zapisane'),
            renderSelectedImageCards(selectedProductPhotos, 'Nowy plik'),
        ].join('');

        const manufacturingImagesHtml = [
            renderExistingImageCards(manufacturingImages, 'Zapisane'),
            renderSelectedImageCards(selectedManufacturingImages, 'Nowe zdjęcie wytwarzania'),
        ].join('');

        container.style.display = 'block';

        container.innerHTML = `
        <div class="current-assets-heading">
            <div>
                <strong>Obecne pliki</strong>
                <span>Zapisane oraz oczekujące na przesłanie</span>
            </div>
        </div>

        ${renderAssetSection('Zdjęcia produktu', productPhotoHtml)}
        ${renderAssetSection('Instrukcje wytwarzania', manufacturingImagesHtml)}
        ${renderExistingLinks('Pliki DXF', dxfFiles)}
        ${renderSelectedFiles('Nowe pliki DXF', selectedDxfFiles)}
    `;
    }
    function closeProductModal() {
        document.getElementById('productModal').classList.remove('active');
    }

    // Report modal functions
    function openReportModal() {
        const modal = document.getElementById('reportModal');
        const title = document.getElementById('reportModalTitle');
        const form = document.getElementById('reportForm');

        title.textContent = 'Nowe zgłoszenie';
        form.reset();

        modal.classList.add('active');
    }

    function closeReportModal() {
        document.getElementById('reportModal').classList.remove('active');
    }

    // Nickname modal functions
    function openNicknameModal(userId = null) {
        const modal = document.getElementById('nicknameModal');
        const title = document.getElementById('nicknameModalTitle');
        const form = document.getElementById('nicknameForm');

        if (userId) {
            title.textContent = 'Edytuj Nickname';
            // Load user data
            loadUserForEdit(userId);
        } else {
            title.textContent = 'Dodaj Nickname';
            form.reset();
        }

        modal.classList.add('active');
    }

    function closeNicknameModal() {
        document.getElementById('nicknameModal').classList.remove('active');
    }

    // Generic modal functions for compatibility
    window.openModal = function (id) {
        const modal = document.getElementById(id);
        if (modal) modal.classList.add('active');
    };

    window.closeModal = function (id) {
        const modal = document.getElementById(id);
        if (modal) modal.classList.remove('active');
    };

    // FORM HANDLERS
    async function handleProductSubmit(e) {
        e.preventDefault();

        const form = e.target;
        const formData = new FormData(form);
        const editIndex = form.dataset.editIndex;
        const isEdit = editIndex !== '';
        const skuCode = String(formData.get('productCode') || '').trim();
        const selectedDepartment =
            String(formData.get('department') || '').trim() || currentDepartment;

        formData.set('department', selectedDepartment);
        formData.set('id', skuCode);
        formData.set('name', formData.get('productName') || '');
        formData.set('dimension', formData.get('productDimension') || '');
        formData.set('weight', formData.get('productWeight') || '');
        formData.set('assignedTo', formData.get('productAssignedTo') || '');

        try {
            const saveUrl = isEdit
                ? `${SERVER_URL}/api/products/${encodeURIComponent(skuCode)}?dept=${encodeURIComponent(selectedDepartment)}`
                : `${SERVER_URL}/api/products/add?dept=${encodeURIComponent(selectedDepartment)}`;

            const response = await fetch(saveUrl, {
                method: isEdit ? 'PUT' : 'POST',
                body: formData,
            });

            if (!response.ok) {
                const errorData = await response.json().catch(() => ({}));
                throw new Error(productErrorMessage(errorData, 'Nie udało się zapisać produktu'));
            }

            showNotification(
                isEdit ? 'Produkt został zaktualizowany' : 'Produkt został dodany',
                'success',
            );
            closeProductModal();
            currentDepartment = selectedDepartment;
            const productDepartmentFilter = document.getElementById('productDepartmentFilter');
            if (productDepartmentFilter) productDepartmentFilter.value = currentDepartment;
            loadProducts();
        } catch (error) {
            console.error('Error saving product:', error);
            showNotification(error.message || 'Błąd podczas zapisywania produktu', 'error');
        }
    }

    function productErrorMessage(errorData, fallback) {
        if (errorData?.error) return errorData.error;
        if (errorData?.message) return errorData.message;
        return fallback;
    }

    async function handleReportSubmit(e) {
        e.preventDefault();

        const form = e.target;
        const formData = new FormData(form);

        const reportData = {
            departmentId: formData.get('reportDepartment'),
            title: formData.get('reportTitle'),
            description: formData.get('reportDescription'),
            priority: formData.get('reportPriority'),
            attachments: [], // Handle file uploads separately if needed
        };

        try {
            // For now, just show success since we don't have reports API
            showNotification('Zgłoszenie zostało wysłane', 'success');
            closeReportModal();
        } catch (error) {
            console.error('Error creating report:', error);
            showNotification('Błąd podczas wysyłania zgłoszenia', 'error');
        }
    }

    async function handleNicknameSubmit(e) {
        e.preventDefault();

        const ip = document.getElementById('userId').value;
        const nickname = document.getElementById('newNickname').value.trim();
        const department = document.getElementById('nicknameDepartment').value;
        const realName = document.getElementById('nicknameRealName').value.trim();

        if (!nickname) {
            showNotification('Nickname jest wymagany', 'error');
            return;
        }

        try {
            const response = await fetch(`${SERVER_URL}/admin/update-nickname`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ ip, nickname, department, realName }),
            });

            if (!response.ok) throw new Error('Failed to update nickname');

            showNotification('Nickname został zaktualizowany', 'success');
            closeNicknameModal();
            loadNicknames();
        } catch (error) {
            console.error('Error updating nickname:', error);
            showNotification('Błąd podczas aktualizacji nickname', 'error');
        }
    }

    // CRUD OPERATIONS
    function editProduct(index) {
        const product = productsData[index];
        if (!product) return;

        openProductModal(index);
    }

    async function deleteProduct(index) {
        const product = productsData[index];
        if (!product) return;
        if (!(await confirm('Czy na pewno chcesz usunąć ten produkt?'))) return;

        try {
            const skuCode = getProductCode(product);
            const response = await fetch(
                `${SERVER_URL}/api/products/${encodeURIComponent(skuCode)}?dept=${encodeURIComponent(currentDepartment)}`,
                { method: 'DELETE' },
            );

            if (!response.ok) {
                const errorData = await response.json().catch(() => ({}));
                throw new Error(productErrorMessage(errorData, 'Nie udało się usunąć produktu'));
            }

            showNotification('Produkt został usunięty', 'success');
            loadProducts();
        } catch (error) {
            console.error('Error deleting product:', error);
            showNotification(error.message || 'Błąd podczas usuwania produktu', 'error');
        }
    }

    async function editReport(reportId) {
        // Similar to editDepartment - load and populate form
        console.log('Editing report:', reportId);
        showNotification('Funkcja edycji zgłoszeń wkrótce dostępna', 'warning');
    }

    async function resolveReport(reportId) {
        // Placeholder function
        showNotification('Funkcja rozwiązywania zgłoszeń wkrótce dostępna', 'warning');
    }

    async function deleteReport(reportId) {
        // Placeholder function
        showNotification('Funkcja usuwania zgłoszeń wkrótce dostępna', 'warning');
    }

    async function editNickname(ip, currentNick, currentDepartment, currentRealName) {
        // Create or show edit modal
        let modal = document.getElementById('nicknameEditModal');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'nicknameEditModal';
            modal.className = 'modal';
            modal.innerHTML = `
            <div class="modal-content">
                <h2>Edytuj użytkownika</h2>
                <div class="form-group">
                    <label for="editNickname">Nickname:</label>
                    <input type="text" id="editNickname" class="form-input">
                </div>
                <div class="form-group">
                    <label for="editDepartment">Dział:</label>
                    <select id="editDepartment" class="form-input">
                        <option value="">Nieprzypisany</option>
                        <option value="progi">Progi</option>
                        <option value="zarzadca">Zarządca działu</option>
                    </select>
                </div>
                <div class="form-group">
                    <label for="editRealName">Nazwa użytkownika:</label>
                    <input type="text" id="editRealName" class="form-input">
                </div>
                <div class="form-actions">
                    <button class="cancel-button" onclick="closeNicknameEditModal()">Anuluj</button>
                    <button class="submit-button" onclick="saveNickname('${ip}')">Zapisz</button>
                </div>
            </div>
        `;
            document.body.appendChild(modal);
        }

        // Populate form with current data
        document.getElementById('editNickname').value = currentNick || '';
        document.getElementById('editDepartment').value = currentDepartment || '';
        document.getElementById('editRealName').value = currentRealName || '';

        modal.classList.add('active');
    }

    async function saveNickname(ip) {
        const nickname = document.getElementById('editNickname').value.trim();
        const department = document.getElementById('editDepartment').value;
        const realName = document.getElementById('editRealName').value.trim();

        if (!nickname) {
            showNotification('Nickname jest wymagany', 'error');
            return;
        }

        try {
            const response = await fetch(`${SERVER_URL}/admin/update-nickname`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ ip, nickname, department, realName }),
            });

            if (!response.ok) throw new Error('Failed to update nickname');

            showNotification('Użytkownik został zaktualizowany', 'success');
            closeNicknameEditModal();
            loadNicknames();
        } catch (error) {
            console.error('Error updating nickname:', error);
            showNotification('Błąd podczas aktualizacji użytkownika', 'error');
        }
    }

    function closeNicknameEditModal() {
        const modal = document.getElementById('nicknameEditModal');
        if (modal) {
            modal.classList.remove('active');
        }
    }

    async function removeNickname(ip) {
        if (!(await confirm('Czy na pewno chcesz usunąć nickname dla tego IP?'))) return;

        try {
            const response = await fetch(`${SERVER_URL}/admin/nickname/${encodeURIComponent(ip)}`, {
                method: 'DELETE',
            });

            if (!response.ok) throw new Error('Failed to remove nickname');

            showNotification('Nickname został usunięty', 'success');
            loadNicknames();
        } catch (error) {
            console.error('Error removing nickname:', error);
            showNotification('Błąd podczas usuwania nickname', 'error');
        }
    }

    async function banUser(userId) {
        // Placeholder function
        showNotification('Funkcja banowania użytkowników wkrótce dostępna', 'warning');
    }

    async function unbanUser(userId) {
        // Placeholder function
        showNotification('Funkcja odbanowywania użytkowników wkrótce dostępna', 'warning');
    }

    function searchNicknames() {
        const searchTerm = document.getElementById('nicknameSearch').value.toLowerCase().trim();

        if (!searchTerm) {
            loadNicknames(); // Reload all if search is empty
            return;
        }

        // Filter current nicknames list
        const cards = document.querySelectorAll('.nickname-card');
        cards.forEach((card) => {
            const nickname = card.querySelector('.nickname-name')?.textContent.toLowerCase() || '';

            const matches = nickname.includes(searchTerm);

            card.style.display = matches ? 'block' : 'none';
        });
    }

    function filterNicknamesByDepartment() {
        // Reload data to apply department filter
        loadNicknames();
    }

    // UTILITY FUNCTIONS
    function filterProducts() {
        productsPage = 1;
        loadProducts();
    }

    function getProductName(product) {
        return product.Model || product.details?.Model || product.name || 'Bez nazwy';
    }

    function getProductCode(product) {
        return product.SKU || product.details?.SKU || product.id || 'Brak kodu';
    }

    function getFilenameFromPath(filePath) {
        const normalized = String(filePath || '').trim();
        if (!normalized) return '';
        return decodeURIComponent(normalized.split('/').pop() || normalized);
    }

    function getProductPhotoPaths(product) {
        const photos = product?.details?.sourceDetails?.productPhotos;
        return [
            ...new Set(
                [
                    product?.imagePath,
                    product?.details?.imagePath,
                    ...(Array.isArray(photos) ? photos : []),
                ]
                    .filter(Boolean)
                    .map((photo) => String(photo).trim()),
            ),
        ];
    }

    function getFirstProductImagePath(product) {
        return (
            getProductPhotoPaths(product)[0] ||
            product?.Wytwarzanie?.images?.[0] ||
            product?.details?.Wytwarzanie?.images?.[0] ||
            ''
        );
    }

    function getProductPhotoFileNames(product) {
        return getProductPhotoPaths(product).map(getFilenameFromPath).filter(Boolean);
    }

    function getManufacturingImagePaths(product) {
        const images = product?.details?.Wytwarzanie?.images;
        return Array.isArray(images) ? images.filter(Boolean) : [];
    }

    window.changeProductsPage = function (page) {
        if (page < 1 || page > productsTotalPages || page === productsPage) return;
        productsPage = page;
        loadProducts();
    };

    function updateLaserFieldVisibility() {
        const laserGroup = document.getElementById('laserGroup');
        if (laserGroup) {
            laserGroup.style.display = 'none';
        }
    }

    function showNotification(message, type = 'success') {
        if (window.AppToasts?.show) {
            window.AppToasts.show({
                variant: type,
                title:
                    type === 'success'
                        ? 'Gotowe'
                        : type === 'error'
                          ? 'Nie można wykonać akcji'
                          : undefined,
                message,
            });
            return;
        }

        alert(message);
    }

    // ORDER MANAGEMENT FUNCTIONS
    let currentStatsDepartment = 'all';
    let pendingDepartmentMove = null;

    function getDepartmentName(departmentId) {
        return (
            availableProductDepartments.find((department) => department.id === departmentId)
                ?.name ||
            departmentId ||
            '-'
        );
    }

    function ensureMoveOrderDepartmentModal() {
        let modal = document.getElementById('moveOrderDepartmentModal');
        if (modal) return modal;

        modal = document.createElement('div');
        modal.id = 'moveOrderDepartmentModal';
        modal.className = 'modal';
        modal.innerHTML = `
            <div class="modal-content admin-form-modal-content" style="max-width: 520px;">
                <div class="admin-form-modal-header">
                    <div>
                        <h2>Zmień dział</h2>
                        <p id="moveOrderDepartmentSubtitle">Wybierz docelowy dział.</p>
                    </div>
                    <button type="button" class="modal-close" onclick="closeMoveOrderDepartmentModal()">&times;</button>
                </div>
                <div class="admin-form-modal-body">
                    <div class="form-group">
                        <label for="moveOrderDepartmentSelect">Nowy dział</label>
                        <select id="moveOrderDepartmentSelect" class="department-select"></select>
                    </div>
                </div>
                <div class="admin-form-modal-footer">
                    <button type="button" class="btn btn-secondary" onclick="closeMoveOrderDepartmentModal()">Anuluj</button>
                    <button type="button" class="btn btn-primary" id="confirmMoveOrderDepartmentBtn" onclick="submitMoveOrderDepartment()">Przenieś</button>
                </div>
            </div>
        `;
        document.body.appendChild(modal);
        return modal;
    }

    function openMoveOrderDepartmentModal(orderId, orderType, fromDepartment) {
        pendingDepartmentMove = { orderId, orderType, fromDepartment };
        const modal = ensureMoveOrderDepartmentModal();
        const subtitle = document.getElementById('moveOrderDepartmentSubtitle');
        const select = document.getElementById('moveOrderDepartmentSelect');
        const typeLabel = orderType === 'hurt' ? 'zamówienie hurtowe' : 'brak';

        if (subtitle) {
            subtitle.textContent = `Przenieś ${typeLabel} #${orderId} z działu ${getDepartmentName(fromDepartment)}.`;
        }
        if (select) {
            select.innerHTML = availableProductDepartments
                .filter((department) => department.id !== fromDepartment)
                .map(
                    (department) =>
                        `<option value="${escapeHtmlAdmin(department.id)}">${escapeHtmlAdmin(department.name)}</option>`,
                )
                .join('');
        }

        modal.classList.add('active');
    }

    function closeMoveOrderDepartmentModal() {
        const modal = document.getElementById('moveOrderDepartmentModal');
        if (modal) modal.classList.remove('active');
        pendingDepartmentMove = null;
    }

    async function submitMoveOrderDepartment() {
        if (!pendingDepartmentMove) return;

        const select = document.getElementById('moveOrderDepartmentSelect');
        const button = document.getElementById('confirmMoveOrderDepartmentBtn');
        const toDepartment = select?.value;
        if (!toDepartment) {
            showNotification('Wybierz dział docelowy', 'warning');
            return;
        }

        const { orderId, orderType, fromDepartment } = pendingDepartmentMove;
        const endpoint =
            orderType === 'hurt'
                ? `/orders_list/${encodeURIComponent(orderId)}/department?department=${encodeURIComponent(fromDepartment)}`
                : `/api/braki-orders/${encodeURIComponent(orderId)}/department?dept=${encodeURIComponent(fromDepartment)}`;

        try {
            if (button) button.disabled = true;
            const response = await fetch(`${SERVER_URL}${endpoint}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ fromDepartment, toDepartment }),
            });

            if (!response.ok) {
                const error = await response.json().catch(() => ({}));
                throw new Error(error.error || 'Nie udało się zmienić działu');
            }

            closeMoveOrderDepartmentModal();
            showNotification('Dział został zmieniony', 'success');
            await loadCurrentOrderType();
        } catch (error) {
            console.error('Error moving order department:', error);
            showNotification(error.message || 'Błąd podczas zmiany działu', 'error');
        } finally {
            if (button) button.disabled = false;
        }
    }

    async function viewOrderDetails(orderId, orderType, department = null) {
        const normalizedOrderType =
            orderType === 'braki' || orderType === 'shortage' ? 'braki' : 'hurt';
        // Search in specific lists based on context
        let order = null;
        if (department && allAggregatedOrders.length > 0) {
            order = allAggregatedOrders.find(
                (o) =>
                    (o.id === orderId || String(o.id) === String(orderId)) &&
                    getLaserOrderSource(o) === normalizedOrderType &&
                    (!department || o._dept === department),
            );
        }

        if (!order) {
            order = currentOrdersList.find(
                (o) => o.id === orderId || String(o.id) === String(orderId),
            );
        }

        if (!order && allAggregatedOrders.length > 0) {
            order = allAggregatedOrders.find(
                (o) => o.id === orderId || String(o.id) === String(orderId),
            );
        }

        if (!order) {
            showNotification('Nie znaleziono szczegółów zamówienia', 'error');
            return;
        }

        const modal = document.getElementById('orderDetailsModal');
        const content = document.getElementById('orderDetailsContent');
        const formatDate = (value) => {
            if (!value || value === '-') return 'Brak daty';
            const dateValue = new Date(value);
            return Number.isNaN(dateValue.getTime())
                ? String(value)
                : dateValue.toLocaleDateString('pl-PL');
        };
        const getValue = (...values) => {
            const value = values.find((item) => item !== undefined && item !== null && item !== '');
            return value === undefined ? '-' : value;
        };
        const getOptionalValue = (...values) =>
            values.find((item) => item !== undefined && item !== null && item !== '') || '';
        const renderDetail = (label, value, modifier = '') => `
            <div class="order-detail-field ${modifier}">
                <span>${escapeHtml(label)}</span>
                <strong>${escapeHtml(String(getValue(value)))}</strong>
            </div>
        `;
        const getDepartmentName = (departmentId) => {
            const id = departmentId || currentProductionDepartment;
            const departmentData = availableProductDepartments.find((item) => item.id === id);
            return departmentData?.name || id || '-';
        };
        const isLaserItemDetails = Boolean(
            department &&
            (order._table === 'orders' ||
                order._table === 'braki' ||
                order._warehouseOrderId !== undefined),
        );
        const isWarehouseMasterDetails = order._type === 'warehouse-master';
        const productName = getValue(order.Nazwa, order.Model, order.name, 'Bez nazwy');
        const orderNumber = getValue(
            order._warehouseOrderNumber,
            order.order_id,
            order.orderId,
            order._groupLabel,
            order.id,
        );
        const companyName = getOptionalValue(order._warehouseOrderCompany, order.company);
        const sourceName =
            normalizedOrderType === 'hurt'
                ? order._type === 'department'
                    ? 'Zamówienie działowe'
                    : 'Hurt'
                : 'Braki';
        const name = isLaserItemDetails
            ? productName
            : getValue(order.Nazwa, order.name, order.company, 'Bez nazwy');
        const sku = getValue(order.SKU, order.sku, order.Kod);
        const quantity = getValue(order.Sztuki, order.quantity, order._totalQty, 0);
        const departmentName = getDepartmentName(department);
        const addedDate = formatDate(order['Data dodania'] || order.createdAt || order.created_at);
        const deadline = formatDate(
            order._warehouseOrderDateTo || order.dateTo || order.deadline || order.Termin,
        );
        const description = getOptionalValue(order.Opis, order.description, order.uwagi);
        const receiver = getOptionalValue(order.Do?.kto, order.kto, order.receiver);
        const createdBy = getOptionalValue(order.createdByNick, order.createdBy);
        const statusClass = getOrderStatusClass(order, normalizedOrderType);
        const statusText = getOrderStatusText(order, normalizedOrderType);
        const typeLabel = isWarehouseMasterDetails
            ? 'Magazyn'
            : normalizedOrderType === 'hurt'
              ? 'Hurt'
              : 'Braki';
        const progressPercent =
            normalizedOrderType === 'hurt' && Number.isFinite(order._progressPct)
                ? Math.max(0, Math.min(order._progressPct, 100))
                : null;

        content.innerHTML = `
            <section class="order-details-hero">
                <div>
                    <span class="order-details-type">${escapeHtml(typeLabel)}</span>
                    <h3>${escapeHtml(String(name))}</h3>
                    <div class="order-details-meta">
                        <span class="status-badge ${statusClass}">${escapeHtml(statusText)}</span>
                        <code>ID: ${escapeHtml(String(order.id || '-'))}</code>
                        <span>${escapeHtml(addedDate)}</span>
                    </div>
                </div>
            </section>

            <section class="order-details-grid">
                ${
                    isLaserItemDetails && normalizedOrderType === 'hurt'
                        ? renderDetail('Produkt', productName) +
                          renderDetail('Kod SKU', sku) +
                          renderDetail('Wymiar', getValue(order.Wymiar, order.dimension)) +
                          renderDetail('Ilość sztuk', quantity, 'order-detail-strong') +
                          renderDetail('Zamówienie', orderNumber) +
                          (companyName ? renderDetail('Firma', companyName) : '') +
                          renderDetail('Źródło', sourceName) +
                          renderDetail('Dział', departmentName) +
                          (deadline !== 'Brak daty' ? renderDetail('Termin', deadline) : '')
                        : isLaserItemDetails
                          ? renderDetail('Produkt', productName) +
                            renderDetail('Kod SKU', sku) +
                            renderDetail('Wymiar', getValue(order.Wymiar, order.dimension)) +
                            renderDetail('Ilość sztuk', quantity, 'order-detail-strong') +
                            renderDetail('Brak / zlecenie', orderNumber) +
                            renderDetail('Źródło', sourceName) +
                            renderDetail('Dział', departmentName) +
                            (receiver ? renderDetail('Odbiorca', receiver) : '') +
                            (deadline !== 'Brak daty' ? renderDetail('Termin', deadline) : '')
                          : isWarehouseMasterDetails
                            ? renderDetail(
                                  'Zamowienie magazynowe',
                                  getValue(order.orderNumber, order.id),
                              ) +
                              renderDetail('Firma', getValue(order.company, order.name)) +
                              renderDetail('Lacznie sztuk', quantity, 'order-detail-strong') +
                              renderDetail('Pozycje', getValue(order._itemCount, '-')) +
                              renderDetail(
                                  'Gotowe na produkcji',
                                  `${getValue(order._completedQty, 0)} szt.`,
                              ) +
                              renderDetail(
                                  'Pozostale',
                                  `${getValue(order._remainingQty, 0)} szt.`,
                              ) +
                              (deadline !== 'Brak daty' ? renderDetail('Termin', deadline) : '') +
                              renderDetail('Status', getValue(order.statusLabel, order.status))
                            : normalizedOrderType === 'hurt'
                              ? renderDetail('Firma', getValue(order.company, order.name)) +
                                renderDetail('Łącznie sztuk', quantity, 'order-detail-strong') +
                                renderDetail('Pozycje', getValue(order._itemCount, '-')) +
                                renderDetail('Gotowe', `${getValue(order._completedQty, 0)} szt.`) +
                                renderDetail(
                                    'Pozostałe',
                                    `${getValue(order._remainingQty, 0)} szt.`,
                                ) +
                                (deadline !== 'Brak daty' ? renderDetail('Termin', deadline) : '') +
                                renderDetail('Dział', departmentName)
                              : renderDetail('Kod SKU', sku) +
                                renderDetail('Wymiar', getValue(order.Wymiar, order.dimension)) +
                                renderDetail('Ilość sztuk', quantity, 'order-detail-strong') +
                                renderDetail('Dział', departmentName) +
                                (receiver ? renderDetail('Odbiorca', receiver) : '') +
                                (deadline !== 'Brak daty' ? renderDetail('Termin', deadline) : '')
                }
            </section>

            ${
                progressPercent !== null
                    ? `
            <section class="order-details-section">
                <div class="order-details-section-title">
                    <span>Postęp produkcji</span>
                    <strong>${progressPercent}%</strong>
                </div>
                <div class="order-details-progress">
                    <span style="width: ${progressPercent}%"></span>
                </div>
            </section>`
                    : ''
            }

            ${
                isWarehouseMasterDetails
                    ? `
            <section class="order-details-section">
                <div class="order-details-section-title">
                    <span>Segmenty dzialow</span>
                </div>
                ${renderDepartmentProgressSegments(order.departmentProgress)}
            </section>
            <section class="order-details-section">
                <a class="btn btn-primary" href="/dzialy/magazyn/warehouse-order-detail.html?id=${encodeURIComponent(order.id)}">
                    Zobacz szczegoly
                </a>
            </section>`
                    : ''
            }

            ${
                description
                    ? `
            <section class="order-details-section">
                <div class="order-details-section-title">
                    <span>Opis / uwagi</span>
                </div>
                <div class="order-details-description">${escapeHtml(String(description))}</div>
            </section>`
                    : ''
            }

            ${
                createdBy
                    ? `<div class="order-details-footer-note">Dodano przez: ${escapeHtml(String(createdBy))}</div>`
                    : ''
            }
        `;

        modal.classList.add('active');
    }

    function toggleOrderDetails(orderKey) {
        const detailsId = `details-${orderKey.replace(/[^a-zA-Z0-9]/g, '_')}`;
        const detailsElement = document.getElementById(detailsId);

        if (detailsElement) {
            const isVisible = detailsElement.style.display !== 'none';
            detailsElement.style.display = isVisible ? 'none' : 'block';

            // Toggle expanded class on parent card
            const card = detailsElement.closest('.order-card');
            if (card) {
                card.classList.toggle('expanded', !isVisible);
            }
        }
    }

    async function resolveOrder(orderId, department) {
        const order = currentOrdersList.find(
            (item) => item.id === orderId || String(item.id) === String(orderId),
        );
        if (!order) {
            showNotification('Nie znaleziono zamówienia do oznaczenia jako gotowe', 'error');
            return;
        }

        if (isShortageDone(order)) {
            showNotification('Ten brak jest już oznaczony jako gotowy', 'success');
            return;
        }

        if (!(await confirm('Czy na pewno chcesz oznaczyć ten brak jako gotowy?'))) return;

        const orderDepartment = order.department || department || currentProductionDepartment;
        const archivedAtTimestamp = Date.now();
        const archiveOrder = {
            id: order.id,
            name: order.Nazwa || order.name || '',
            Nazwa: order.Nazwa || order.name || '',
            Kategoria: order.Kategoria || order.category || '',
            SKU: order.SKU || order.sku || order.Kod || '',
            Wymiar: order.Wymiar || order.dimension || '',
            Sztuki: order.Sztuki || order.quantity || 1,
            'Do kogo': order['Do kogo'] || order.assignedTo || '',
            Laser: order.Laser || order.laser || '',
            StatusCode: 'DONE',
            Status: 'Gotowe',
            'Data dodania': order['Data dodania'] || order.createdAt || order.created_at,
            Uwagi: order.Uwagi || order.remarks || order.notes || '',
            archivedAt: new Date(archivedAtTimestamp).toLocaleDateString('pl-PL'),
            archivedAtTimestamp,
            createdAt: order.createdAt || order.lastModified || archivedAtTimestamp,
            createdBy: order.createdBy,
            createdByNick: order.createdByNick,
        };

        try {
            try {
                await fetch(
                    `${SERVER_URL}/braki_stats?department=${encodeURIComponent(orderDepartment)}`,
                    {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            sku: archiveOrder.SKU || '',
                            name: archiveOrder.Nazwa || '',
                            quantity: archiveOrder.Sztuki || 1,
                            department: orderDepartment,
                        }),
                    },
                );
            } catch (statsError) {
                console.error('Error updating braki stats:', statsError);
            }

            const response = await fetch(
                `${SERVER_URL}/api/braki/complete-order?department=${encodeURIComponent(orderDepartment)}`,
                {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        department: orderDepartment,
                        orderId,
                        archiveOrder,
                    }),
                },
            );

            if (!response.ok) {
                const error = await response.json().catch(() => ({}));
                throw new Error(error.error || 'Failed to mark shortage as done');
            }

            showNotification('Brak został oznaczony jako gotowy', 'success');
            await loadCurrentOrderType();
        } catch (error) {
            console.error('Error resolving shortage:', error);
            showNotification(error.message || 'Błąd podczas oznaczania braku jako gotowy', 'error');
        }
    }

    // Make functions globally available
    window.editProduct = editProduct;
    window.deleteProduct = deleteProduct;
    window.viewOrderDetails = viewOrderDetails;
    window.resolveOrder = resolveOrder;
    window.openMoveOrderDepartmentModal = openMoveOrderDepartmentModal;
    window.closeMoveOrderDepartmentModal = closeMoveOrderDepartmentModal;
    window.submitMoveOrderDepartment = submitMoveOrderDepartment;
    window.toggleOrderDetails = toggleOrderDetails;
    window.saveNickname = saveNickname;
    window.closeNicknameEditModal = closeNicknameEditModal;
    window.removeNickname = removeNickname;
    window.editReport = editReport;
    window.resolveReport = resolveReport;
    window.deleteReport = deleteReport;
    window.editNickname = editNickname;
    window.banUser = banUser;
    window.unbanUser = unbanUser;
    window.searchNicknames = searchNicknames;
    window.regenerateApiKey = regenerateApiKey;
    window.loadBrakiApiData = loadBrakiApiData;

    // BRAKI API MANAGEMENT
    let brakiApiKey = '';
    let magazynApiKey = '';
    let driverApiKey = '';
    let selectedMondayApiDoc = 'braki';

    async function loadBrakiApiData() {
        bindMondayApiSwitcher();
        await loadApiKeys();
        renderBrakiApiDetails();
        await loadApiLogs();
    }

    function bindMondayApiSwitcher() {
        document.querySelectorAll('[data-api-doc]').forEach((button) => {
            if (button.dataset.bound === 'true') return;
            button.dataset.bound = 'true';
            button.addEventListener('click', async () => {
                selectedMondayApiDoc = button.dataset.apiDoc || 'braki';
                document.querySelectorAll('[data-api-doc]').forEach((entry) => {
                    entry.classList.toggle('active', entry === button);
                });
                renderBrakiApiDetails();
                await loadApiLogs();
            });
        });
    }

    async function loadApiKeys() {
        try {
            const [brakiResponse, magazynResponse, driverResponse] = await Promise.all([
                fetch(`${SERVER_URL}/admin/braki-api-keys`),
                fetch(`${SERVER_URL}/admin/magazyn-api-keys`),
                fetch(`${SERVER_URL}/admin/driver-api-keys`),
            ]);
            if (!brakiResponse.ok || !magazynResponse.ok || !driverResponse.ok) {
                throw new Error('Failed to load API keys');
            }

            const brakiData = await brakiResponse.json();
            const magazynData = await magazynResponse.json();
            const driverData = await driverResponse.json();
            brakiApiKey = brakiData.brakiApiKey || '';
            magazynApiKey = magazynData.magazynApiKey || '';
            driverApiKey = driverData.driverApiKey || '';
        } catch (error) {
            console.error('Error loading API keys:', error);
            showNotification('Błąd podczas ładowania kluczy API', 'error');
            brakiApiKey = '';
            magazynApiKey = '';
            driverApiKey = '';
        }
    }

    function renderBrakiApiDetails() {
        const container = document.getElementById('brakiApiDepartmentDetails');
        if (!container) return;

        if (selectedMondayApiDoc === 'warehouse') {
            renderWarehouseApiDetails(container);
            return;
        }
        if (selectedMondayApiDoc === 'driver') {
            renderDriverApiDetails(container);
            return;
        }

        const brakiKey = brakiApiKey || 'Brak klucza';
        const endpointPath = '/api/braki/add-shortage';
        const exampleUrl = `${endpointPath}?brakiApiKey=YOUR_BRAKI_API_KEY&productData=SKU12345x2|SKU67890x1&orderId=AA-123`;

        container.innerHTML = `
            <h3>Braki API</h3>
            <div class="api-endpoint">
                <h4>Endpoint:</h4>
                <code class="endpoint-url">GET ${escapeHtml(endpointPath)}</code>
            </div>

            <div class="api-auth">
                <h4>Autoryzacja:</h4>
                <div class="auth-info">
                    <p><strong>Parametr URL:</strong> <code>brakiApiKey=YOUR_BRAKI_API_KEY</code></p>
                    <p><strong>Klucz Braki API:</strong> <span id="selectedBrakiApiKey">${escapeHtml(brakiKey)}</span></p>
                    <button class="btn btn-sm btn-secondary api-regenerate-key" onclick="regenerateApiKey()">
                        Wygeneruj nowy klucz
                    </button>
                </div>
            </div>

            <div class="api-format">
                <h4>Parametry URL:</h4>
                <pre class="json-example">brakiApiKey=YOUR_BRAKI_API_KEY
productData=SKU12345x2|SKU67890x1
orderId=AA-123</pre>
                <p><strong>Uwagi:</strong><br>
                    - brakiApiKey i productData są wymagane<br>
                    - productData ma format SKUxilość, np. SKU12345x2<br>
                    - kilka produktów można przekazać znakiem |, np. SKU12345x2|SKU67890x1<br>
                    - dział braku wynika z przypisania SKU w bazie produktów<br>
                    - orderId jest opcjonalny<br>
                    - model, wymiar i przypisanie są uzupełniane automatycznie z bazy SKU<br>
                    - jeśli SKU nie istnieje, API zwróci HTTP 200 z wpisem w failed</p>
            </div>

            <div class="api-example">
                <h4>Przykład użycia:</h4>
                <pre class="code-example">GET ${escapeHtml(exampleUrl)}</pre>
            </div>

            <div class="api-example">
                <h4>Przykład użycia (JavaScript):</h4>
                <pre class="code-example">fetch('${escapeHtml(exampleUrl)}')
.then(response => response.json())
.then(data => console.log(data));</pre>
            </div>

            <div class="api-example">
                <h4>Przykładowa odpowiedź:</h4>
                <pre class="code-example">${escapeHtml(`{
  "success": true,
  "created": [
    {
      "id": 501,
      "sku": "SKU12345",
      "quantity": 2,
      "department": "progi",
      "orderId": "AA-123"
    }
  ],
  "failed": [
    {
      "sku": "SKU67890",
      "quantity": 1,
      "reason": "Product not found"
    }
  ]
}`)}</pre>
            </div>
        `;
    }

    function renderWarehouseMethod({ method, path, description, body, response, responseExample }) {
        return `
            <div class="api-endpoint">
                <h4>${escapeHtml(description)}</h4>
                <code class="endpoint-url">${escapeHtml(method)} ${escapeHtml(path)}</code>
                ${body ? `<pre class="json-example">${escapeHtml(body)}</pre>` : ''}
                ${response ? `<p>${escapeHtml(response)}</p>` : ''}
                ${responseExample ? `<h5>Przykładowa odpowiedź:</h5><pre class="code-example">${escapeHtml(responseExample)}</pre>` : ''}
            </div>
        `;
    }

    function bindWarehouseApiSections(container) {
        const buttons = container.querySelectorAll('[data-warehouse-api-section-btn]');
        const sections = container.querySelectorAll('[data-warehouse-api-section]');
        const bulkSection = container.querySelector('[data-warehouse-api-section="bulk"]');
        const palletWeightsEndpoint = [...container.querySelectorAll('.api-endpoint')].find(
            (endpoint) =>
                endpoint
                    .querySelector('.endpoint-url')
                    ?.textContent.includes('/warehouse-pallets/weights'),
        );
        if (bulkSection && palletWeightsEndpoint) {
            bulkSection.prepend(palletWeightsEndpoint);
        }
        const showSection = (sectionName) => {
            buttons.forEach((button) => {
                button.classList.toggle(
                    'active',
                    button.dataset.warehouseApiSectionBtn === sectionName,
                );
            });
            sections.forEach((section) => {
                section.hidden = section.dataset.warehouseApiSection !== sectionName;
            });
        };

        buttons.forEach((button) => {
            button.addEventListener('click', () =>
                showSection(button.dataset.warehouseApiSectionBtn || 'shared'),
            );
        });
        showSection('small');
    }

    function renderDriverApiDetails(container) {
        const driverKey = driverApiKey || 'Brak klucza';
        const activeJobsPath = '/api/monday/driver/jobs/active?driverApiKey=YOUR_DRIVER_API_KEY';
        const palletDetailsPath =
            '/api/monday/driver/pallets/{palletId}?driverApiKey=YOUR_DRIVER_API_KEY';
        const pickupPath =
            '/api/monday/driver/pallets/{palletId}/pickup?driverApiKey=YOUR_DRIVER_API_KEY';
        const deliverPath =
            '/api/monday/driver/pallets/{palletId}/deliver?driverApiKey=YOUR_DRIVER_API_KEY';

        container.innerHTML = `
            <h3>Driver API</h3>
            <div class="api-auth">
                <h4>Autoryzacja:</h4>
                <div class="auth-info">
                    <p><strong>Klucz:</strong> <code>driverApiKey=YOUR_DRIVER_API_KEY</code> w query string; dla wywołań z JSON body może być też w body.</p>
                    <p><strong>Klucz Driver API:</strong> <span id="selectedDriverApiKey">${escapeHtml(driverKey)}</span></p>
                    <button class="btn btn-sm btn-secondary api-regenerate-key" onclick="regenerateApiKey()">
                        Wygeneruj nowy klucz
                    </button>
                </div>
            </div>
            <div class="api-format">
                <h4>Kontrakt:</h4>
                <p>
                    Aktywne zlecenia to palety w statusie <code>waiting_for_driver_pickup</code> albo
                    <code>picked_up_by_driver</code>. Po <code>pickup</code> paleta przechodzi na
                    <code>picked_up_by_driver</code>, a po <code>deliver</code> na <code>delivered_by_driver</code>.
                    Zmiany są broadcastowane przez Socket.IO event <code>driver_api_update</code>; nowe zgłoszenie
                    z order.html ma <code>type: "driver_new_job"</code>.
                </p>
                <p>
                    Pole <code>orderType</code> rozdziela zamówienia normalne (<code>BULK</code>) i małe
                    (<code>SMALL</code>). Endpointy paletowe i wagi palet działają tylko dla <code>BULK</code>.
                    Dla <code>SMALL</code> pozycje niezebrane po zakończeniu zbierania trafiają do Braków, a paczki
                    są obsługiwane przez endpointy aplikacji <code>/api/warehouse-orders/{orderId}/packages</code>.
                </p>
                <h4>Endpointy:</h4>
                ${renderWarehouseMethod({
                    method: 'GET',
                    path: activeJobsPath,
                    description: '1. Pobierz aktywne zlecenia do zabrania',
                    response:
                        'Zwraca palety oczekujące na odbiór albo będące już u kierowcy wraz ze skrótem zamówienia, firmą, działem, statusem i podsumowaniem wagi.',
                    responseExample: `{
  "jobs": [
    {
      "id": 25,
      "warehouseOrderId": 42,
      "warehouseOrderNumber": "ACME-2026-07-20-001",
      "company": "ACME",
      "ownerDepartment": "progi",
      "name": "P01",
      "status": "waiting_for_driver_pickup",
      "statusLabel": "Czeka na odbiór kierowcy",
      "summary": {
        "itemCount": 4,
        "quantity": 12,
        "totalWeightKg": 86.4
      }
    }
  ]
}`,
                })}
                ${renderWarehouseMethod({
                    method: 'GET',
                    path: palletDetailsPath,
                    description: '2. Pobierz szczegóły danej palety',
                    response:
                        'Zwraca pełne dane palety, pozycje na palecie, SKU, modele, ilości, dział oraz podsumowanie wagi.',
                    responseExample: `{
  "id": 25,
  "name": "P01",
  "status": "waiting_for_driver_pickup",
  "warehouseOrderNumber": "ACME-2026-07-20-001",
  "company": "ACME",
  "items": [
    {
      "id": 101,
      "sourceType": "department",
      "orderNumber": "ACME-2026-07-20-001-progi",
      "sku": "SKU12345",
      "model": "Listwa 80 prawa",
      "quantity": 2,
      "department": "progi"
    }
  ]
}`,
                })}
                ${renderWarehouseMethod({
                    method: 'POST',
                    path: pickupPath,
                    description: '3. Kierowca zgłasza, że zabrał paletę',
                    response:
                        'Ustawia paletę na picked_up_by_driver, blokuje ją dla edycji i wysyła broadcast driver_pallet_picked_up do aplikacji kierowców oraz widoków magazynu.',
                })}
                ${renderWarehouseMethod({
                    method: 'POST',
                    path: deliverPath,
                    description: '4. Kierowca zgłasza dostarczenie palety',
                    response:
                        'Ustawia paletę na delivered_by_driver i wysyła broadcast driver_pallet_delivered. Jeżeli wszystkie palety działu są dostarczone, a pozycje gotowe i przypisane, zamówienie działowe automatycznie przechodzi na SENT_TO_WAREHOUSE.',
                    responseExample: `{
  "pallet": {
    "id": 25,
    "name": "P01",
    "status": "delivered_by_driver",
    "statusLabel": "Dostarczona przez kierowcę"
  },
  "autoReadyOrders": [
    {
      "id": 11,
      "orderNumber": "ACME-2026-07-20-001-progi",
      "department": "progi",
      "warehouseOrderId": 42
    }
  ]
}`,
                })}
            </div>
        `;
    }

    function renderWarehouseApiDetails(container) {
        const magazynKey = magazynApiKey || 'Brak klucza';
        const readyPath = '/api/monday/warehouse/orders/ready?magazynApiKey=YOUR_MAGAZYN_API_KEY';
        const detailsPath =
            '/api/monday/warehouse/orders/{orderId}/details?magazynApiKey=YOUR_MAGAZYN_API_KEY';
        const claimPath =
            '/api/monday/warehouse/orders/{orderId}/claim?magazynApiKey=YOUR_MAGAZYN_API_KEY';
        const bulkStatusPath =
            '/api/monday/warehouse/orders/{orderId}/items/status?magazynApiKey=YOUR_MAGAZYN_API_KEY';
        const collectedPath =
            '/api/monday/warehouse/orders/{orderId}/items/collected?magazynApiKey=YOUR_MAGAZYN_API_KEY';
        const notCollectedPath =
            '/api/monday/warehouse/orders/{orderId}/items/not-collected?magazynApiKey=YOUR_MAGAZYN_API_KEY';
        const finishPath =
            '/api/monday/warehouse/orders/{orderId}/finish?magazynApiKey=YOUR_MAGAZYN_API_KEY';
        const warehousePalletWeightsPath =
            '/api/monday/warehouse/orders/{orderId}/warehouse-pallets/weights?magazynApiKey=YOUR_MAGAZYN_API_KEY';
        const createPackagePath =
            '/api/monday/warehouse/orders/{orderId}/packages?magazynApiKey=YOUR_MAGAZYN_API_KEY';
        const finishPackagePath =
            '/api/monday/warehouse/orders/{orderId}/packages/{packageId}/finish?magazynApiKey=YOUR_MAGAZYN_API_KEY';
        const noPalletsTransportPath =
            '/api/warehouse-orders/{orderId}/no-pallets/transport-pallets';
        const palletsTransportWeightsPath =
            '/api/warehouse-orders/{orderId}/pallets/transport-weights';
        const compactOrderResponse = `{
  "id": 42,
  "orderNumber": "ACME-2026-07-20-001",
  "company": "ACME",
  "companyLogoUrl": "/assets/order-contractors/ACME.png",
  "status": "COLLECTING",
  "statusLabel": "Zbieranie",
  "packingStartedAt": "2026-07-20T08:20:00.000Z",
  "noPallets": false,
  "invertedPacking": false,
  "packingSessions": [
    {
      "userId": 7,
      "username": "jan",
      "startedAt": "2026-07-20T08:20:00.000Z",
      "endedAt": null,
      "finished": false
    }
  ],
  "counts": {
    "itemCount": 2,
    "collectedCount": 1,
    "notCollectedCount": 1,
    "totalQuantity": 5
  },
  "items": [
    {
      "id": 101,
      "sku": "SKU12345",
      "name": "Listwa 80 prawa",
      "productName": "Listwa 80 prawa",
      "model": "Listwa 80 prawa",
      "position": "A-03-02",
      "warehousePosition": "A-03-02",
      "quantity": 2,
      "status": "COLLECTED",
      "statusLabel": "Zebrane",
      "palletId": 12,
      "palletName": "M01",
      "images": ["/dzialy/progi/bolmazdj/SKU12345.png"]
    }
  ],
  "pallets": [
    {
      "id": 12,
      "name": "M01",
      "type": "EuPaleta",
      "status": "in_progress",
      "statusLabel": "W trakcie",
      "locked": false,
      "ready": false,
      "manualWeightKg": null,
      "itemCount": 1,
      "items": [101],
      "summary": {
        "itemCount": 1,
        "baseWeightKg": 25,
        "productsWeightKg": 18.4,
        "extraWeightKg": 0,
        "manualWeightKg": null,
        "totalWeightKg": 43.4,
        "isManualWeight": false
      }
    }
  ]
}`;

        container.innerHTML = `
            <h3>Magazyn API</h3>
            <div class="api-auth">
                <h4>Autoryzacja:</h4>
                <div class="auth-info">
                    <p><strong>Wymagane:</strong> aktywna sesja użytkownika z dostępem do systemu oraz klucz Magazyn API.</p>
                    <p><strong>Klucz:</strong> <code>magazynApiKey=YOUR_MAGAZYN_API_KEY</code> w query string; dla wywołań z JSON body może być też w body.</p>
                    <p><strong>Klucz Magazyn API:</strong> <span id="selectedMagazynApiKey">${escapeHtml(magazynKey)}</span></p>
                    <button class="btn btn-sm btn-secondary api-regenerate-key" onclick="regenerateApiKey()">
                        Wygeneruj nowy klucz
                    </button>
                </div>
            </div>

            <div class="api-format">
                <h4>Kontrakt odpowiedzi:</h4>
                <p>
                    Endpointy z pozycjami zwracają przy produkcie <code>sku</code>, <code>model</code>,
                    <code>name</code>/<code>productName</code> oraz pozycję magazynową jako
                    <code>position</code>/<code>warehousePosition</code>. Status pozycji w aktualizacji to
                    <code>COLLECTED</code> albo <code>NOT_COLLECTED</code>. Przy <code>COLLECTED</code> można przekazać <code>quantity</code> na konkretnym elemencie tablicy <code>items</code>/<code>itemIds</code>, jeśli zebrano tylko część sztuk z pozycji. Gdy <code>quantity</code> jest mniejsze niż ilość pozycji, API automatycznie dzieli pozycję: zebrana część zostaje oznaczona jako <code>COLLECTED</code>, a pozostała ilość zostaje jako <code>NOT_COLLECTED</code> do produkcji. Gdy <code>quantity</code> jest większe niż dostępna ilość pozycji, API zwraca HTTP 400. Przy aktualizacji można wysłać
                    <code>updatedAt</code>, <code>timestamp</code> albo <code>serverTimestamp</code>; gdy pozycja
                    zmieniła się później na serwerze, API zwróci HTTP 409 z listą konfliktów.
                    Palety mają własny workflow status w polu <code>status</code>:
                    <code>in_progress</code>, <code>waiting_for_driver_pickup</code>,
                    <code>picked_up_by_driver</code>, <code>delivered_by_driver</code>.
                    Pole <code>ready</code> jest kompatybilnym skrótem: <code>true</code> oznacza paletę poza
                    <code>in_progress</code>, czyli zablokowaną dla edycji.
                    Waga palety jest brana z pola fallbackowego, gdy <code>manualWeightKg</code> jest poprawną
                    liczbą; wtedy <code>summary.totalWeightKg</code> równa się tej wartości. Gdy
                    <code>manualWeightKg</code> jest puste albo nieustawione, waga jest liczona dynamicznie:
                    waga bazowa palety + waga produktów + <code>extraWeight</code>.
                </p>
                <h4>Endpointy:</h4>
                <div class="api-switcher" role="tablist" aria-label="Dokumentacja Magazyn API">
                    <button type="button" class="api-switcher-btn active" data-warehouse-api-section-btn="small">Małe zamówienia</button>
                    <button type="button" class="api-switcher-btn" data-warehouse-api-section-btn="bulk">Duże zamówienia</button>
                    <button type="button" class="api-switcher-btn" data-warehouse-api-section-btn="shared">Współdzielone</button>
                </div>
                <div data-warehouse-api-section="shared">
                ${renderWarehouseMethod({
                    method: 'GET',
                    path: readyPath,
                    description: '1. Pobierz aktywne zamówienia dostępne dla magazynu',
                    response:
                        'Zwraca niearchiwalne zamówienia magazynowe, które nie są w statusie NEW. To lista skrócona: bez items i bez pallets, z licznikami oraz companyLogoUrl.',
                    responseExample: `[
  {
    "id": 42,
    "orderNumber": "ACME-2026-07-20-001",
    "company": "ACME",
    "companyLogoUrl": "/assets/order-contractors/ACME.png",
    "status": "READY_FOR_COLLECTION",
    "statusLabel": "Do spakowania",
    "distributedAt": null,
    "packingStartedAt": null,
    "readyAt": null,
    "archivedAt": null,
    "dateTo": "2026-07-25T00:00:00.000Z",
    "noPallets": false,
    "invertedPacking": false,
    "createdBy": "Adam",
    "createdAt": "2026-07-20T08:15:00.000Z",
    "updatedAt": "2026-07-20T08:15:00.000Z",
    "counts": {
      "itemCount": 2,
      "collectedCount": 0,
      "notCollectedCount": 2,
      "totalQuantity": 5
    }
  }
]`,
                })}
                ${renderWarehouseMethod({
                    method: 'GET',
                    path: detailsPath,
                    description: '2. Pobierz detale zamówienia bez claimowania',
                    response:
                        'Zwraca pełne dane zamówienia, pozycje produktów, palety oraz departmentReadiness, czyli status gotowości poszczególnych działów. Nie zmienia statusu zamówienia.',
                    responseExample: `{
  "id": 42,
  "orderNumber": "ACME-2026-07-20-001",
  "company": "ACME",
  "companyLogoUrl": "/assets/order-contractors/ACME.png",
  "status": "IN_PRODUCTION_SHORTAGES",
  "statusLabel": "W produkcji - braki",
  "packingStartedAt": "2026-07-20T08:20:00.000Z",
  "noPallets": true,
  "invertedPacking": false,
  "counts": {
    "itemCount": 2,
    "collectedCount": 1,
    "notCollectedCount": 0,
    "totalQuantity": 5
  },
  "items": [
    {
      "id": 101,
      "sku": "SKU12345",
      "name": "Listwa 80 prawa",
      "productName": "Listwa 80 prawa",
      "model": "Listwa 80 prawa",
      "position": "A-03-02",
      "warehousePosition": "A-03-02",
      "dimension": "80",
      "department": "ss",
      "departmentName": "SS",
      "quantity": 2,
      "status": "PRODUCTION_READY",
      "statusLabel": "Gotowe z produkcji",
      "palletId": 12,
      "palletName": "M01",
      "sortOrder": 0,
      "updatedAt": "2026-07-20T08:25:00.000Z",
      "images": ["/dzialy/progi/bolmazdj/SKU12345.png"]
    }
  ],
  "pallets": [
    {
      "id": 12,
      "name": "M01",
      "type": "EuPaleta",
      "status": "in_progress",
      "statusLabel": "W trakcie",
      "locked": false,
      "ready": false,
      "manualWeightKg": null,
      "itemCount": 1,
      "items": [101],
      "summary": {
        "itemCount": 1,
        "baseWeightKg": 25,
        "productsWeightKg": 18.4,
        "extraWeightKg": 0,
        "manualWeightKg": null,
        "totalWeightKg": 43.4,
        "isManualWeight": false
      }
    }
  ],
  "departmentReadiness": [
    {
      "id": 77,
      "orderNumber": "ACME-2026-07-20-001-ss",
      "department": "ss",
      "departmentName": "SS",
      "status": "SENT_TO_WAREHOUSE",
      "statusLabel": "Wysłane do magazynu",
      "isReadyForWarehouse": true,
      "itemCount": 1
    }
  ]
}`,
                })}
                ${renderWarehouseMethod({
                    method: 'GET/POST',
                    path: claimPath,
                    description: '3. Claimuj zamówienie i rozpocznij zbieranie',
                    body: `{
  "noPallets": false,
  "invertedPacking": false
}`,
                    response:
                        'Wymaga zalogowanego użytkownika. Zmienia status zamówienia na COLLECTING i zwraca pełne dane z items, images, pallets, packages oraz packingSessions. Przy pierwszym claimie ustawia packingStartedAt oraz zapisuje decyzje noPallets i invertedPacking. Po rozpoczęciu pakowania kolejne claimy nie mogą już zmienić tych flag. Każdy zalogowany użytkownik wywołujący claim dostaje własną sesję pakowania. noPallets dotyczy wyłącznie dużych zamówień; dla orderType=SMALL przekazanie noPallets/withoutPallets zwraca HTTP 400. Jeśli noPallets=true dla dużego zamówienia, API utworzy magazynową paletę M01, o ile jeszcze jej nie ma. Jeśli invertedPacking=true przy pierwszym claimie, API ustawi wszystkie pozycje jako COLLECTED. Zamówienia w statusie NEW nie można claimować.',
                    responseExample: compactOrderResponse,
                })}
                ${renderWarehouseMethod({
                    method: 'PATCH',
                    path: bulkStatusPath,
                    description: '4. Zmień status wielu pozycji jednym wywołaniem',
                    body: `{
  "items": [
    { "id": 101, "status": "COLLECTED", "quantity": 7, "palletName": "M01", "packageName": "P01", "updatedAt": "2026-07-20T08:25:00.000Z" },
    { "id": 102, "status": "NOT_COLLECTED", "serverTimestamp": 1784535900000 }
  ]
}`,
                    response:
                        'Endpoint uniwersalny. Dla COLLECTED w orderType=BULK można przekazać palletId albo palletName, a w orderType=SMALL packageId albo packageName. Opcjonalne quantity oznacza liczbę zebranych sztuk z danej pozycji; gdy jest mniejsze niż ilość pozycji, API zrobi częściową realizację i zostawi resztę jako NOT_COLLECTED. Dla NOT_COLLECTED przypisanie do palety i paczki jest czyszczone. Odpowiedź zawiera całe zamówienie po aktualizacji.',
                    responseExample: compactOrderResponse,
                })}
                ${renderWarehouseMethod({
                    method: 'POST',
                    path: collectedPath,
                    description: '4a. Oznacz wiele pozycji jako zebrane',
                    body: `{
  "palletId": 12,
  "packageName": "P01",
  "itemIds": [
    101,
    { "id": 102, "quantity": 7 },
    { "id": 103, "quantity": 2, "palletName": "M02", "packageName": "P02" }
  ]
}`,
                    response:
                        'Endpoint uniwersalny. palletId/palletName może być wspólny dla wszystkich pozycji w orderType=BULK, a packageId/packageName dla orderType=SMALL. Alternatywnie każdy element tablicy items/itemIds może mieć własny cel. Jeśli element jest obiektem, może też mieć quantity, np. { "id": 102, "quantity": 7 }; wtedy API zbiera tylko podaną liczbę sztuk i zostawia resztę jako NOT_COLLECTED.',
                    responseExample: compactOrderResponse,
                })}
                ${renderWarehouseMethod({
                    method: 'POST',
                    path: notCollectedPath,
                    description: '4b. Oznacz wiele pozycji jako niezebrane',
                    body: `{
  "itemIds": [101, 102, 103]
}`,
                    response:
                        'Czyści przypisanie wskazanych pozycji do palety oraz paczki i ustawia status NOT_COLLECTED.',
                    responseExample: `{
  "id": 42,
  "orderNumber": "ACME-2026-07-20-001",
  "company": "ACME",
  "companyLogoUrl": "/assets/order-contractors/ACME.png",
  "status": "COLLECTING",
  "statusLabel": "Zbieranie",
  "counts": {
    "itemCount": 3,
    "collectedCount": 0,
    "notCollectedCount": 3,
    "totalQuantity": 8
  },
  "items": [
    {
      "id": 101,
      "sku": "SKU12345",
      "status": "NOT_COLLECTED",
      "statusLabel": "Niezebrane",
      "palletId": null,
      "palletName": null,
      "packageId": null,
      "packageName": null
    }
  ],
  "pallets": []
}`,
                })}
                ${renderWarehouseMethod({
                    method: 'POST',
                    path: warehousePalletWeightsPath,
                    description: '5. Zapisz wagi palet magazynowych',
                    body: `{
  "pallets": [
    { "palletId": 12, "manualWeightKg": 124.5 },
    { "name": "M02", "weightKg": 88.2 }
  ]
}`,
                    response:
                        'Wymaga zalogowanego użytkownika i klucza Magazyn API. Działa tylko dla zamówień orderType=BULK, noPallets=false w statusie COLLECTING i tylko dla palet magazynowych, czyli palet bez ownerDepartmentId. Dla orderType=SMALL zwraca HTTP 409, bo paczki są obsługiwane osobnymi endpointami. Zapisuje manualWeightKg, ustawia wskazane palety na status delivered_by_driver, blokuje je dla dalszej edycji i nie zmienia statusu zamówienia. Odpowiedź zwraca pełne zamówienie; palety mają ready=true, locked=true, summary.isManualWeight=true i summary.totalWeightKg równe ręcznej wadze.',
                    responseExample: `{
  "id": 42,
  "orderNumber": "ACME-2026-07-20-001",
  "status": "COLLECTING",
  "noPallets": false,
  "pallets": [
    {
      "id": 12,
      "name": "M01",
      "status": "delivered_by_driver",
      "statusLabel": "Dostarczona przez kierowcę",
      "locked": true,
      "ready": true,
      "manualWeightKg": 124.5,
      "summary": {
        "itemCount": 3,
        "baseWeightKg": 25,
        "productsWeightKg": 42.6,
        "extraWeightKg": 0,
        "manualWeightKg": 124.5,
        "totalWeightKg": 124.5,
        "isManualWeight": true
      }
    }
  ]
}`,
                })}
                ${renderWarehouseMethod({
                    method: 'GET/POST',
                    path: finishPath,
                    description: '6. Zakończ zbieranie zamówienia',
                    response:
                        'Wymaga zalogowanego użytkownika. Zapisuje endedAt jego sesji pakowania. Jeśli inni użytkownicy, którzy claimowali zamówienie, jeszcze nie skończyli, zwraca sukces z waitingForPackers=true i komunikatem. Dopiero gdy wszyscy zakończą, API tworzy/zwraca zamówienia działowe i ustawia IN_PRODUCTION_SHORTAGES dla pozycji NOT_COLLECTED albo ustawia WAITING_FOR_TRANSPORT, gdy wszystko jest zebrane.',
                    responseExample: `{
  "warehouseOrderId": 42,
  "status": "COLLECTING",
  "finished": false,
  "waitingForPackers": true,
  "pendingPackers": [
    {
      "userId": 8,
      "username": "anna",
      "startedAt": "2026-07-20T08:22:00.000Z",
      "endedAt": null,
      "finished": false
    }
  ],
  "message": "Twoje zakończenie zbierania zostało zapisane. Czekamy jeszcze na: anna. Zamówienie zostanie przekazane dalej, gdy wszyscy pakujący zakończą zbieranie.",
  "order": {
    "id": 42,
    "orderNumber": "ACME-2026-07-20-001",
    "company": "ACME",
    "orderType": "BULK",
    "companyLogoUrl": "/assets/order-contractors/ACME.png",
    "status": "COLLECTING",
    "statusLabel": "Zbieranie",
    "counts": {
      "itemCount": 2,
      "collectedCount": 1,
      "notCollectedCount": 0,
      "totalQuantity": 5
    },
    "items": [],
    "pallets": []
  }
}`,
                })}
                </div>
                <div data-warehouse-api-section="small" hidden>
                ${renderWarehouseMethod({
                    method: 'POST',
                    path: createPackagePath,
                    description: '7. Utwórz paczkę dla małego zamówienia',
                    body: `{
  "name": "P01",
  "weightKg": 12.4
}`,
                    response:
                        'Wymaga zalogowanego użytkownika i klucza Magazyn API. Działa tylko dla zamówień orderType=SMALL. Nazwa jest opcjonalna; bez niej API utworzy kolejną nazwę P01, P02... Waga jest opcjonalna i zapisywana w polu weightKg.',
                    responseExample: `{
  "id": 55,
  "name": "P01",
  "weightKg": 12.4,
  "glsParcelNumber": null,
  "itemCount": 0,
  "items": [],
  "summary": {
    "itemCount": 0,
    "quantity": 0
  }
}`,
                })}
                ${renderWarehouseMethod({
                    method: 'POST',
                    path: finishPackagePath,
                    description: '8. Finalizuj paczkę',
                    body: `{
  "weightKg": 13.1
}`,
                    response:
                        'Działa tylko dla zamówień orderType=SMALL. Waga jest opcjonalna; jeśli zostanie przekazana, API zapisuje ją w weightKg i od tej chwili zwracana paczka korzysta z tej wartości. Paczka musi mieć przypisane pozycje i wszystkie muszą być w statusie COLLECTED. Finalizacja ustawia workflow status paczki na READY/Gotowa. Endpoint jest przygotowany pod GLS: request/response z przyszłego wywołania GLS będą zapisane w data/uploads/warehouse-gls-labels i powiązane w glsMetadata paczki.',
                    responseExample: `{
  "package": {
    "id": 55,
    "name": "P01",
    "weightKg": 13.1,
    "status": "READY",
    "statusLabel": "Gotowa",
    "items": [101, 102],
    "summary": {
      "quantity": 5
    }
  },
  "order": {
    "id": 42,
    "orderType": "SMALL",
    "packages": [
      { "id": 55, "name": "P01", "weightKg": 13.1 }
    ]
  }
}`,
                })}
                </div>
                <div data-warehouse-api-section="bulk" hidden>
                ${renderWarehouseMethod({
                    method: 'POST',
                    path: noPalletsTransportPath,
                    description: '7. Zakończ tryb bez palet ręcznymi wagami',
                    body: `{
  "pallets": [
    { "weightKg": 124.5 },
    { "weightKg": 88.2 }
  ]
}`,
                    response:
                        'Endpoint dla dużych zamówień. Działa tylko gdy zamówienie ma noPallets=true, status IN_PRODUCTION_SHORTAGES i wszystkie aktywne zamówienia działowe zgłosiły gotowość do magazynu. Usuwa dotychczasowe palety zamówienia, tworzy M01, M02... z ręczną wagą, przypisuje wszystkie pozycje do M01, ustawia każdą utworzoną paletę na delivered_by_driver i ustawia zamówienie na WAITING_FOR_TRANSPORT.',
                    responseExample: `{
  "id": 42,
  "orderNumber": "ACME-2026-07-20-001",
  "status": "WAITING_FOR_TRANSPORT",
  "noPallets": true,
  "pallets": [
    {
      "name": "M01",
      "status": "delivered_by_driver",
      "statusLabel": "Dostarczona przez kierowcę",
      "locked": true,
      "ready": true,
      "manualWeightKg": 124.5,
      "summary": {
        "quantity": 5,
        "isManualWeight": true,
        "totalWeightKg": 124.5
      }
    },
    {
      "name": "M02",
      "status": "delivered_by_driver",
      "statusLabel": "Dostarczona przez kierowcę",
      "locked": true,
      "ready": true,
      "manualWeightKg": 88.2,
      "summary": {
        "quantity": 0,
        "isManualWeight": true,
        "totalWeightKg": 88.2
      }
    }
  ]
}`,
                })}
                ${renderWarehouseMethod({
                    method: 'POST',
                    path: palletsTransportWeightsPath,
                    description: '8. Zakończ tryb z paletami ręcznymi wagami',
                    body: `{
  "pallets": [
    { "name": "M01", "weightKg": 124.5 },
    { "name": "D01", "weightKg": 88.2 }
  ]
}`,
                    response:
                        'Endpoint dla dużych zamówień. Działa tylko gdy zamówienie ma noPallets=false, status IN_PRODUCTION_SHORTAGES i wszystkie aktywne zamówienia działowe zgłosiły gotowość do magazynu. Nie tworzy palet. Po nazwie dopasowuje wszystkie istniejące palety zamówienia, także działowe, zapisuje im manualWeightKg, ustawia każdą dopasowaną paletę na delivered_by_driver i ustawia zamówienie na WAITING_FOR_TRANSPORT. Kolejność palet w body nie ma znaczenia.',
                    responseExample: `{
  "id": 42,
  "orderNumber": "ACME-2026-07-20-001",
  "status": "WAITING_FOR_TRANSPORT",
  "noPallets": false,
  "pallets": [
    {
      "name": "M01",
      "status": "delivered_by_driver",
      "statusLabel": "Dostarczona przez kierowcę",
      "locked": true,
      "ready": true,
      "manualWeightKg": 124.5,
      "summary": {
        "isManualWeight": true,
        "totalWeightKg": 124.5
      }
    },
    {
      "name": "D01",
      "status": "delivered_by_driver",
      "statusLabel": "Dostarczona przez kierowcę",
      "locked": true,
      "ready": true,
      "manualWeightKg": 88.2,
      "summary": {
        "isManualWeight": true,
        "totalWeightKg": 88.2
      }
    }
  ]
}`,
                })}
                </div>
            </div>
        `;
        bindWarehouseApiSections(container);
    }

    async function regenerateApiKey() {
        const isWarehouseApi = selectedMondayApiDoc === 'warehouse';
        const isDriverApi = selectedMondayApiDoc === 'driver';
        const apiName = isDriverApi ? 'Driver API' : isWarehouseApi ? 'Magazyn API' : 'Braki API';
        const endpoint = isDriverApi
            ? '/admin/regenerate-driver-api-key'
            : isWarehouseApi
              ? '/admin/regenerate-magazyn-api-key'
              : '/admin/regenerate-braki-api-key';

        if (
            !(await confirm(
                `Czy na pewno chcesz wygenerować nowy klucz ${apiName}? Stary klucz przestanie działać we wszystkich integracjach.`,
            ))
        )
            return;

        try {
            const response = await fetch(`${SERVER_URL}${endpoint}`, {
                method: 'POST',
            });

            if (!response.ok) throw new Error('Failed to regenerate API key');

            const result = await response.json();
            if (isDriverApi) {
                driverApiKey = result.driverApiKey || '';
            } else if (isWarehouseApi) {
                magazynApiKey = result.magazynApiKey || '';
            } else {
                brakiApiKey = result.brakiApiKey || '';
            }
            renderBrakiApiDetails();

            showNotification('Nowy klucz API został wygenerowany', 'success');
        } catch (error) {
            console.error('Error regenerating API key:', error);
            showNotification('Błąd podczas generowania nowego klucza API', 'error');
        }
    }

    async function loadApiLogs() {
        const logsContainer = document.getElementById('apiLogs');
        logsContainer.innerHTML = '<div class="loading">Ładowanie logów...</div>';
        const endpoint =
            selectedMondayApiDoc === 'driver'
                ? '/admin/driver-api-logs'
                : selectedMondayApiDoc === 'warehouse'
                  ? '/admin/magazyn-api-logs'
                  : '/admin/braki-api-logs';

        try {
            const response = await fetch(`${SERVER_URL}${endpoint}`);
            if (!response.ok) throw new Error('Failed to load API logs');

            const logs = await response.json();
            renderApiLogs(logs);
        } catch (error) {
            console.error('Error loading API logs:', error);
            logsContainer.innerHTML = '<div class="error">Błąd podczas ładowania logów API</div>';
        }
    }
    // PRINT JOBS MANAGEMENT
    let printJobsClients = [];
    let printJobsDepartments = [];
    let printJobsList = [];
    let printJobStatuses = [];
    let selectedPrintJobsDepartmentId = '';
    let selectedPrintJobsFilterDepartmentId = '';
    let selectedPrintJobsClientId = '';
    let printJobSKUSuggestions = [];
    let printJobSKUActiveIndex = -1;
    let printJobSKUListOpen = false;
    const printJobColumnDefinitions = [
        ['id', 'ID'],
        ['department', 'Dział'],
        ['client', 'Klient'],
        ['sku', 'SKU'],
        ['name', 'Nazwa'],
        ['filePath', 'Plik'],
        ['quantity', 'Ilość'],
        ['color', 'Kolor'],
        ['size', 'Rozmiar'],
        ['status', 'Status'],
        ['created', 'Utworzono'],
        ['claimed', 'Pobrano'],
        ['completed', 'Zakończono'],
        ['actions', 'Akcje'],
    ];
    const printJobHiddenColumns = new Set();

    function formatPrintJobDate(value) {
        if (!value) return '-';
        return new Date(value).toLocaleString('pl-PL');
    }

    function getPrintJobStatusLabel(status) {
        const statusEntry = printJobStatuses.find((item) => item.code === status);
        return statusEntry?.label || statusEntry?.name || status || '-';
    }

    function getPrintJobStatusColor(status) {
        const statusEntry = printJobStatuses.find((item) => item.code === status);
        return statusEntry?.color || '#64748b';
    }

    function getSelectedPrintJobsClient() {
        return printJobsClients.find(
            (item) => String(item.id) === String(selectedPrintJobsClientId),
        );
    }

    function getSKUValue(product) {
        return product?.SKU || product?.sku || product?.SKU || '';
    }

    function getProductNameValue(product) {
        return product?.Model || product?.model || product?.Nazwa || product?.name || '';
    }

    function getProductDimensionValue(product) {
        return product?.['szt.'] || product?.Wymiar || product?.dimension || '';
    }

    function ensurePrintJobAutocompleteStyles() {
        if (document.getElementById('print-job-autocomplete-style')) return;

        const style = document.createElement('style');
        style.id = 'print-job-autocomplete-style';
        style.textContent = `
            #printJobSKUAutocomplete {
                background: #fff;
                border: 1px solid #cbd5e1;
                border-radius: 0 0 8px 8px;
                box-shadow: 0 12px 24px rgba(15, 23, 42, 0.14);
                max-height: 280px;
                overflow-y: auto;
            }
            #printJobSKUAutocomplete .autocomplete-suggestion {
                padding: 0.75rem 0.9rem;
                cursor: pointer;
                border-bottom: 1px solid #e2e8f0;
            }
            #printJobSKUAutocomplete .autocomplete-suggestion:last-child {
                border-bottom: none;
            }
            #printJobSKUAutocomplete .autocomplete-suggestion:hover,
            #printJobSKUAutocomplete .autocomplete-suggestion.active {
                background: #eff6ff;
            }
            #printJobSKUAutocomplete .main-info {
                display: flex;
                justify-content: space-between;
                gap: 0.75rem;
                align-items: baseline;
            }
            #printJobSKUAutocomplete .sku {
                color: #1d4ed8;
                font-weight: 700;
                white-space: nowrap;
            }
            #printJobSKUAutocomplete .name {
                color: #334155;
                font-size: 0.88rem;
                text-align: right;
            }
            #printJobSKUAutocomplete .dimension {
                color: #64748b;
                font-size: 0.78rem;
                margin-top: 0.3rem;
            }
        `;
        document.head.appendChild(style);
    }

    async function loadSelectedPrintJobProducts() {
        const departmentId = document.getElementById('printJobDepartment')?.value;
        const department = printJobsDepartments.find(
            (item) => String(item.id) === String(departmentId),
        );
        const departmentSlug = department?.slug;
        if (!departmentSlug) return [];

        await preloadProductData(departmentSlug);
        return productCache[departmentSlug] || [];
    }

    function hidePrintJobSKUAutocomplete() {
        const autocomplete = document.getElementById('printJobSKUAutocomplete');
        if (autocomplete) autocomplete.style.display = 'none';
        printJobSKUSuggestions = [];
        printJobSKUActiveIndex = -1;
        printJobSKUListOpen = false;
    }

    function applyPrintJobSKUSuggestion(product) {
        const skuInput = document.getElementById('printJobSKU');
        const productNameInput = document.getElementById('printJobProductName');
        const sku = getSKUValue(product);
        const productName = getProductNameValue(product);

        if (skuInput) skuInput.value = sku;
        if (productNameInput && productName) productNameInput.value = productName;
        hidePrintJobSKUAutocomplete();
    }

    function renderPrintJobSKUSuggestions() {
        const autocomplete = document.getElementById('printJobSKUAutocomplete');
        if (!autocomplete) return;

        autocomplete.innerHTML = printJobSKUSuggestions
            .map((product, index) => {
                const sku = escapeHtml(getSKUValue(product));
                const productName = escapeHtml(getProductNameValue(product));
                const dimension = escapeHtml(getProductDimensionValue(product));
                return `
                    <div class="autocomplete-suggestion${index === printJobSKUActiveIndex ? ' active' : ''}" data-index="${index}">
                        <div class="main-info">
                            <span class="sku">${sku}</span>
                            <span class="name">${productName}</span>
                        </div>
                        ${dimension ? `<div class="dimension">${dimension}</div>` : ''}
                    </div>
                `;
            })
            .join('');
        autocomplete.style.display = printJobSKUSuggestions.length ? 'block' : 'none';
        printJobSKUListOpen = printJobSKUSuggestions.length > 0;
    }

    async function updatePrintJobSKUSuggestions(value) {
        const query = String(value || '')
            .trim()
            .toLowerCase();
        if (!query) {
            hidePrintJobSKUAutocomplete();
            return;
        }

        const products = await loadSelectedPrintJobProducts();
        printJobSKUSuggestions = products
            .filter((product) => {
                const sku = String(getSKUValue(product)).toLowerCase();
                const productName = String(getProductNameValue(product)).toLowerCase();
                return sku.includes(query) || productName.includes(query);
            })
            .slice(0, 8);
        printJobSKUActiveIndex = printJobSKUSuggestions.length ? 0 : -1;
        renderPrintJobSKUSuggestions();
    }

    function initializePrintJobAutocomplete() {
        ensurePrintJobAutocompleteStyles();

        const skuInput = document.getElementById('printJobSKU');
        const autocomplete = document.getElementById('printJobSKUAutocomplete');
        const departmentSelect = document.getElementById('printJobDepartment');
        if (!skuInput || !autocomplete || skuInput.dataset.autocompleteReady === 'true') return;

        skuInput.dataset.autocompleteReady = 'true';

        skuInput.addEventListener('input', () => {
            updatePrintJobSKUSuggestions(skuInput.value);
        });

        skuInput.addEventListener('keydown', (event) => {
            if (!printJobSKUListOpen || !printJobSKUSuggestions.length) return;

            if (event.key === 'ArrowDown') {
                event.preventDefault();
                printJobSKUActiveIndex =
                    (printJobSKUActiveIndex + 1) % printJobSKUSuggestions.length;
                renderPrintJobSKUSuggestions();
            } else if (event.key === 'ArrowUp') {
                event.preventDefault();
                printJobSKUActiveIndex =
                    (printJobSKUActiveIndex - 1 + printJobSKUSuggestions.length) %
                    printJobSKUSuggestions.length;
                renderPrintJobSKUSuggestions();
            } else if (event.key === 'Enter') {
                event.preventDefault();
                if (printJobSKUActiveIndex >= 0) {
                    applyPrintJobSKUSuggestion(printJobSKUSuggestions[printJobSKUActiveIndex]);
                }
            } else if (event.key === 'Tab' || event.key === 'Escape') {
                hidePrintJobSKUAutocomplete();
            }
        });

        autocomplete.addEventListener('mousedown', (event) => {
            const suggestion = event.target.closest('.autocomplete-suggestion');
            if (!suggestion) return;
            const index = Number.parseInt(suggestion.dataset.index, 10);
            if (Number.isFinite(index) && printJobSKUSuggestions[index]) {
                applyPrintJobSKUSuggestion(printJobSKUSuggestions[index]);
                event.preventDefault();
            }
        });

        skuInput.addEventListener('blur', () => {
            setTimeout(hidePrintJobSKUAutocomplete, 150);
        });

        departmentSelect?.addEventListener('change', () => {
            selectedPrintJobsDepartmentId = departmentSelect.value;
            skuInput.value = '';
            const productNameInput = document.getElementById('printJobProductName');
            if (productNameInput) productNameInput.value = '';
            hidePrintJobSKUAutocomplete();
        });
    }

    async function loadPrintJobsData() {
        initializePrintJobAutocomplete();

        try {
            const [departmentsResponse, clientsResponse, jobsResponse, statusesResponse] =
                await Promise.all([
                    fetch(`${SERVER_URL}/admin/print-jobs/departments`),
                    fetch(`${SERVER_URL}/admin/print-jobs/clients`),
                    fetch(`${SERVER_URL}/admin/print-jobs/jobs`),
                    fetch(`${SERVER_URL}/admin/print-jobs/statuses`),
                ]);

            if (
                !departmentsResponse.ok ||
                !clientsResponse.ok ||
                !jobsResponse.ok ||
                !statusesResponse.ok
            ) {
                throw new Error('Failed to load print jobs data');
            }

            printJobsDepartments = await departmentsResponse.json();
            printJobsClients = await clientsResponse.json();
            printJobsList = await jobsResponse.json();
            printJobStatuses = await statusesResponse.json();

            renderPrintClientDepartmentSelect();
            renderPrintJobDepartmentSelect();
            renderPrintJobsFilters();
            renderPrintJobsClientDetails();
            renderPrintJobColumnsPanel();
            applyPrintJobsFilters();
        } catch (error) {
            console.error('Error loading print jobs data:', error);
            showNotification('Błąd podczas ładowania kolejki druku', 'error');
        }
    }

    function renderPrintJobDepartmentSelect() {
        const select = document.getElementById('printJobDepartment');
        if (!select) return;

        if (!printJobsDepartments.length) {
            select.innerHTML = '<option value="">Brak klientów druku</option>';
            return;
        }

        select.innerHTML = printJobsDepartments
            .map(
                (department) =>
                    `<option value="${department.id}">${escapeHtml(department.name)}</option>`,
            )
            .join('');
        if (!selectedPrintJobsDepartmentId) {
            selectedPrintJobsDepartmentId = String(printJobsDepartments[0].id);
        }
        select.value = selectedPrintJobsDepartmentId;
    }

    function renderPrintClientDepartmentSelect() {
        const select = document.getElementById('printClientDepartment');
        if (!select) return;

        if (!printJobsDepartments.length) {
            select.innerHTML = '<option value="">Wszystkie działy mają klienta</option>';
            select.disabled = true;
            return;
        }

        select.disabled = false;
        select.innerHTML = printJobsDepartments
            .map(
                (department) =>
                    `<option value="${department.id}">${escapeHtml(department.name)}</option>`,
            )
            .join('');
    }

    function renderPrintJobsFilters() {
        const departmentFilter = document.getElementById('printJobsDepartmentFilter');
        const clientFilter = document.getElementById('printJobsClientFilter');

        if (!selectedPrintJobsFilterDepartmentId && printJobsDepartments.length) {
            selectedPrintJobsFilterDepartmentId = String(printJobsDepartments[0].id);
        }

        if (departmentFilter) {
            departmentFilter.innerHTML = printJobsDepartments
                .map(
                    (department) =>
                        `<option value="${department.id}">${escapeHtml(department.name)}</option>`,
                )
                .join('');
            departmentFilter.value = selectedPrintJobsFilterDepartmentId;
        }

        if (!clientFilter) return;

        const visibleClients = selectedPrintJobsFilterDepartmentId
            ? printJobsClients.filter(
                  (client) =>
                      String(client.department.id) === String(selectedPrintJobsFilterDepartmentId),
              )
            : printJobsClients;

        clientFilter.innerHTML = [
            '<option value="">Wszyscy klienci</option>',
            ...visibleClients.map(
                (client) =>
                    `<option value="${client.id}">${escapeHtml(client.department.name)} - ${escapeHtml(client.name)}</option>`,
            ),
        ].join('');

        if (
            selectedPrintJobsClientId &&
            visibleClients.some((client) => String(client.id) === selectedPrintJobsClientId)
        ) {
            clientFilter.value = selectedPrintJobsClientId;
        } else {
            selectedPrintJobsClientId = '';
            clientFilter.value = '';
        }
    }

    function applyPrintJobsFilters() {
        selectedPrintJobsFilterDepartmentId =
            document.getElementById('printJobsDepartmentFilter')?.value || '';
        if (!selectedPrintJobsFilterDepartmentId && printJobsDepartments.length) {
            selectedPrintJobsFilterDepartmentId = String(printJobsDepartments[0].id);
        }
        selectedPrintJobsClientId = document.getElementById('printJobsClientFilter')?.value || '';
        renderPrintJobsFilters();
        renderPrintJobsClientDetails();

        const jobs = printJobsList.filter((job) => {
            const departmentMatches =
                !selectedPrintJobsFilterDepartmentId ||
                String(job.departmentId) === String(selectedPrintJobsFilterDepartmentId);
            const clientMatches =
                !selectedPrintJobsClientId ||
                String(job.claimedByClientId || '') === String(selectedPrintJobsClientId);
            return departmentMatches && clientMatches;
        });

        renderPrintJobs(jobs);
    }

    function getFilteredPrintJobsClients() {
        return printJobsClients.filter((client) => {
            const departmentMatches =
                !selectedPrintJobsFilterDepartmentId ||
                String(client.department.id) === String(selectedPrintJobsFilterDepartmentId);
            const clientMatches =
                !selectedPrintJobsClientId ||
                String(client.id) === String(selectedPrintJobsClientId);
            return departmentMatches && clientMatches;
        });
    }

    function getPrintJobSizeLabel(size) {
        const labels = {
            small: 'Mały',
            medium: 'Średni',
            large: 'Duży',
        };
        return labels[size] || size || '-';
    }

    function applyPrintJobColumnVisibility() {
        printJobColumnDefinitions.forEach(([key]) => {
            document.querySelectorAll(`[data-print-job-column="${key}"]`).forEach((element) => {
                element.style.display = printJobHiddenColumns.has(key) ? 'none' : '';
            });
        });
    }

    function renderPrintJobColumnsPanel() {
        const panel = document.getElementById('printJobColumnsPanel');
        if (!panel) return;

        panel.innerHTML = printJobColumnDefinitions
            .map(
                ([key, label]) => `
                    <label class="print-column-option">
                        <input type="checkbox" ${printJobHiddenColumns.has(key) ? '' : 'checked'} onchange="togglePrintJobColumn('${key}', this.checked)">
                        <span>${escapeHtml(label)}</span>
                    </label>
                `,
            )
            .join('');
        applyPrintJobColumnVisibility();
    }

    function togglePrintJobColumnsPanel() {
        const modal = document.getElementById('printJobColumnsModal');
        if (!modal) return;

        const isOpen = modal.classList.contains('active') || modal.style.display === 'flex';
        if (isOpen) {
            modal.classList.remove('active');
            modal.style.display = 'none';
        } else {
            renderPrintJobColumnsPanel();
            modal.classList.add('active');
            modal.style.display = 'flex';
        }
    }

    function togglePrintJobColumn(columnKey, visible) {
        if (visible) {
            printJobHiddenColumns.delete(columnKey);
        } else {
            printJobHiddenColumns.add(columnKey);
        }
        applyPrintJobColumnVisibility();
    }

    function renderPrintJobsClientDetails(client) {
        const container = document.getElementById('printJobsClientDetails');
        if (!container) return;

        const clientsToShow = client ? [client] : getFilteredPrintJobsClients();

        if (!clientsToShow.length) {
            container.innerHTML =
                '<div class="print-client-empty">Brak klientow druku dla wybranego dzialu.</div>';
            return;
        }

        container.innerHTML = `
            <div class="print-client-grid">
                ${clientsToShow
                    .map((item) => {
                        const endpoint = `GET /api/print/jobs/claim?apiKey=${item.apiKey}`;
                        return `
                            <article class="print-client-card">
                                <div class="print-client-card-header">
                                    <div>
                                        <h4>${escapeHtml(item.name)}</h4>
                                        <p>${escapeHtml(item.department.name)} (${escapeHtml(item.department.slug)})</p>
                                    </div>
                                    <span class="print-client-status ${item.active ? 'is-active' : 'is-inactive'}">
                                        ${item.active ? 'aktywny' : 'nieaktywny'}
                                    </span>
                                </div>
                                <button type="button" class="print-client-delete" onclick="openDeletePrintClientModal(${item.id})">
                                    Usuń klienta
                                </button>

                                <div class="print-client-stats">
                                    <div>
                                        <span>${item.jobsCount || 0}</span>
                                        <small>joby</small>
                                    </div>
                                    <div>
                                        <span>${item.claimedCount || 0}</span>
                                        <small>claimed</small>
                                    </div>
                                    <div>
                                        <span>${item.completedCount || 0}</span>
                                        <small>done</small>
                                    </div>
                                    <div>
                                        <span>${item.failedCount || 0}</span>
                                        <small>failed</small>
                                    </div>
                                </div>

                                <div class="print-client-api">
                                    <span>Klucz API</span>
                                    <code>${escapeHtml(item.apiKey)}</code>
                                </div>
                                <div class="print-client-endpoint">
                                    <span>Endpoint druku</span>
                                    <code>${escapeHtml(endpoint)}</code>
                                </div>
                            </article>
                        `;
                    })
                    .join('')}
            </div>
        `;
    }

    async function selectPrintJobsClient(clientId) {
        selectedPrintJobsClientId = String(clientId || '');
        hidePrintJobSKUAutocomplete();
        const client = printJobsClients.find(
            (item) => String(item.id) === selectedPrintJobsClientId,
        );

        renderPrintJobsClientDetails(client || null);

        if (!selectedPrintJobsClientId) {
            renderPrintJobs([]);
            return;
        }

        const response = await fetch(
            `${SERVER_URL}/admin/print-jobs/clients/${selectedPrintJobsClientId}/jobs`,
        );
        if (!response.ok) throw new Error('Failed to load print jobs');

        const jobs = await response.json();
        renderPrintJobs(jobs);
    }

    function renderPrintJobs(jobs) {
        const table = document.getElementById('printJobsTable');
        const count = document.getElementById('printJobsCount');

        if (!table) return;

        if (count) {
            count.textContent = jobs.length ? `${jobs.length} jobow` : 'Brak jobow';
        }

        if (!jobs.length) {
            table.innerHTML = `
            <tr>
                <td
                    colspan="14"
                    style="text-align: center; padding: 1rem; color: #94a3b8;"
                >
                    Brak jobow dla wybranych filtrow.
                </td>
            </tr>
        `;
            return;
        }

        table.innerHTML = jobs
            .map((job) => {
                const statusColor = getPrintJobStatusColor(job.status);

                return `
                <tr>
                    <td data-print-job-column="id">
                        ${job.id ?? '-'}
                    </td>

                    <td data-print-job-column="department">
                        ${escapeHtml(job.departmentName || '-')}
                    </td>

                    <td data-print-job-column="client">
                        ${escapeHtml(job.claimedByClientName || '-')}
                    </td>

                    <td data-print-job-column="sku">
                        <strong>${escapeHtml(job.skuCode || '-')}</strong>
                    </td>

                    <td data-print-job-column="name">
                        ${escapeHtml(job.productName || '-')}
                    </td>

                    <td data-print-job-column="filePath">
                        ${escapeHtml(job.filePath || '-')}
                    </td>

                    <td data-print-job-column="quantity">
                        ${job.quantity ?? '-'}
                    </td>

                    <td data-print-job-column="color">
                        ${job.isColor == null ? '-' : job.isColor ? 'Tak' : 'Nie'}
                    </td>

                    <td data-print-job-column="size">
                        ${job.printSize ? escapeHtml(getPrintJobSizeLabel(job.printSize)) : '-'}
                    </td>

                    <td data-print-job-column="status">
                        <span
                            style="
                                display: inline-flex;
                                align-items: center;
                                gap: 0.35rem;
                                font-weight: 600;
                                color: ${statusColor};
                            "
                        >
                            <span
                                style="
                                    width: 8px;
                                    height: 8px;
                                    border-radius: 999px;
                                    background: ${statusColor};
                                    display: inline-block;
                                "
                            ></span>

                            ${escapeHtml(getPrintJobStatusLabel(job.status))}
                        </span>
                    </td>

                    <td data-print-job-column="created">
                        ${formatPrintJobDate(job.createdAt)}
                    </td>

                    <td data-print-job-column="claimed">
                        ${formatPrintJobDate(job.claimedAt)}
                    </td>

                    <td data-print-job-column="completed">
                        ${formatPrintJobDate(job.completedAt)}
                    </td>

                    <td data-print-job-column="actions">
                        <select
                            onchange="updatePrintJobStatus(${job.id}, this.value)"
                            style="
                                padding: 0.35rem 0.5rem;
                                border: 1px solid #cbd5e1;
                                border-radius: 6px;
                            "
                        >
                            ${printJobStatuses
                                .map(
                                    (status) => `
                                        <option
                                            value="${status.code}"
                                            ${job.status === status.code ? 'selected' : ''}
                                        >
                                            ${escapeHtml(
                                                status.label || status.name || status.code || '-',
                                            )}
                                        </option>
                                    `,
                                )
                                .join('')}
                        </select>
                    </td>
                </tr>
            `;
            })
            .join('');

        applyPrintJobColumnVisibility();
    }
    async function handlePrintClientSubmit(event) {
        event.preventDefault();

        const departmentId = document.getElementById('printClientDepartment')?.value;
        const name = document.getElementById('printClientName')?.value.trim();

        if (!departmentId) {
            showNotification('Wybierz dział bez klienta druku', 'warning');
            return;
        }

        try {
            const response = await fetch(`${SERVER_URL}/admin/print-jobs/clients`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ departmentId, name }),
            });

            const result = await response.json();
            if (!response.ok) throw new Error(result.error || 'Failed to create print client');

            selectedPrintJobsClientId = String(result.id);
            document.getElementById('printClientName').value = '';
            showNotification('Klient druku został dodany', 'success');
            await loadPrintJobsData();
        } catch (error) {
            console.error('Error creating print client:', error);
            showNotification(error.message || 'Błąd dodawania klienta druku', 'error');
        }
    }

    let pendingPrintClientDeleteId = null;

    function openDeletePrintClientModal(clientId) {
        pendingPrintClientDeleteId = Number(clientId);
        const client = printJobsClients.find((item) => item.id === pendingPrintClientDeleteId);
        const name = document.getElementById('deletePrintClientName');
        if (name)
            name.textContent = client ? `${client.department.name} - ${client.name}` : 'ten klient';
        const modal = document.getElementById('deletePrintClientModal');
        if (modal) {
            modal.classList.add('active');
            modal.style.display = 'flex';
        }
    }

    function closeDeletePrintClientModal() {
        pendingPrintClientDeleteId = null;
        const modal = document.getElementById('deletePrintClientModal');
        if (modal) {
            modal.classList.remove('active');
            modal.style.display = 'none';
        }
    }

    async function confirmDeletePrintClient() {
        if (!pendingPrintClientDeleteId) return;

        try {
            const response = await fetch(
                `${SERVER_URL}/admin/print-jobs/clients/${pendingPrintClientDeleteId}`,
                {
                    method: 'DELETE',
                },
            );
            const result = await response.json();
            if (!response.ok) throw new Error(result.error || 'Failed to delete print client');

            if (String(selectedPrintJobsClientId) === String(pendingPrintClientDeleteId)) {
                selectedPrintJobsClientId = '';
            }
            closeDeletePrintClientModal();
            showNotification('Klient druku został usunięty', 'success');
            await loadPrintJobsData();
        } catch (error) {
            console.error('Error deleting print client:', error);
            showNotification(error.message || 'Błąd usuwania klienta druku', 'error');
        }
    }

    async function handlePrintJobSubmit(event) {
        event.preventDefault();

        const departmentId = document.getElementById('printJobDepartment')?.value;
        const fileInput = document.getElementById('printJobFile');
        const selectedFile = fileInput?.files?.[0] || null;

        if (!departmentId) {
            showNotification('Wybierz dzial dla joba', 'warning');
            return;
        }

        const skuCode = document.getElementById('printJobSKU')?.value.trim();

        const quantity = document.getElementById('printJobQuantity')?.value;

        const productName = document.getElementById('printJobProductName')?.value.trim();

        if (!skuCode && !selectedFile) {
            showNotification('Podaj SKU albo wgraj plik PDF/DOCX', 'warning');
            return;
        }

        const isColor = Boolean(document.getElementById('printJobIsColor')?.checked);

        const printSize = document.getElementById('printJobSize')?.value || 'medium';

        try {
            const body = new FormData();
            body.append('departmentId', departmentId);
            body.append('skuCode', skuCode || '');
            body.append('quantity', quantity);
            body.append('productName', productName || '');
            body.append('isColor', String(isColor));
            body.append('printSize', printSize);
            body.append('payload', JSON.stringify({ source: 'admin' }));
            if (selectedFile) body.append('file', selectedFile);

            const response = await fetch(`${SERVER_URL}/admin/print-jobs/jobs`, {
                method: 'POST',
                body,
            });

            const result = await response.json();

            if (!response.ok) {
                throw new Error(result.error || 'Failed to create print job');
            }

            document.getElementById('printJobSKU').value = '';
            document.getElementById('printJobQuantity').value = '1';
            document.getElementById('printJobProductName').value = '';
            if (fileInput) fileInput.value = '';
            document.getElementById('printJobIsColor').checked = false;
            document.getElementById('printJobSize').value = 'medium';
            updatePrintJobFileControls();

            showNotification('Job został dodany', 'success');

            await loadPrintJobsData();
        } catch (error) {
            console.error('Error creating print job:', error);

            showNotification(error.message || 'Błąd dodawania joba', 'error');
        }
    }

    function updatePrintJobFileControls() {
        const fileInput = document.getElementById('printJobFile');
        const clearFileButton = document.getElementById('printJobClearFile');
        const fileName = document.getElementById('printJobFileName');
        const selectedFile = fileInput?.files?.[0] || null;
        if (clearFileButton) {
            clearFileButton.disabled = !selectedFile;
        }
        if (fileName) {
            fileName.textContent = selectedFile ? selectedFile.name : 'Plik opcjonalny';
        }
    }

    async function updatePrintJobStatus(jobId, status) {
        try {
            const response = await fetch(`${SERVER_URL}/admin/print-jobs/jobs/${jobId}/status`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ status }),
            });

            const result = await response.json();
            if (!response.ok) throw new Error(result.error || 'Failed to update print job');

            showNotification('Status joba został zmieniony', 'success');
            await loadPrintJobsData();
        } catch (error) {
            console.error('Error updating print job:', error);
            showNotification(error.message || 'Błąd zmiany statusu joba', 'error');
            await loadPrintJobsData();
        }
    }

    async function sendPrintJobTestMail() {
        const button = document.getElementById('printJobTestMailButton');
        const previousHtml = button?.innerHTML;
        if (button) {
            button.disabled = true;
            button.innerHTML = 'Wysyłanie...';
        }

        try {
            const response = await fetch(`${SERVER_URL}/admin/print-jobs/test-alert-mail`, {
                method: 'POST',
            });
            const result = await response.json();
            if (!response.ok) throw new Error(result.error || 'Failed to send test mail');

            const recipients = Array.isArray(result.recipients)
                ? result.recipients.join(', ')
                : 'adminów';
            showNotification(`Testowy mail został wysłany do: ${recipients}`, 'success');
        } catch (error) {
            console.error('Error sending print job test mail:', error);
            showNotification(error.message || 'Błąd wysyłania testowego maila', 'error');
        } finally {
            if (button) {
                button.disabled = false;
                button.innerHTML = previousHtml;
            }
        }
    }

    document.getElementById('printClientForm')?.addEventListener('submit', handlePrintClientSubmit);
    document.getElementById('printJobForm')?.addEventListener('submit', handlePrintJobSubmit);
    document.getElementById('printJobFile')?.addEventListener('change', updatePrintJobFileControls);
    document.getElementById('printJobClearFile')?.addEventListener('click', () => {
        const fileInput = document.getElementById('printJobFile');
        if (fileInput) fileInput.value = '';
        updatePrintJobFileControls();
    });
    updatePrintJobFileControls();

    function renderApiLogs(logs) {
        const logsContainer = document.getElementById('apiLogs');

        if (!logs || logs.length === 0) {
            logsContainer.innerHTML = `
                <div class="api-logs-empty">
                    <strong>Brak logów API</strong>
                    <span>Nie odnotowano jeszcze wywołań integracji.</span>
                </div>
            `;
            return;
        }

        logsContainer.innerHTML = `
            <div class="api-log-list">
                ${logs
                    .map((log) => {
                        const isSuccess = log.status === 'success';
                        const statusLabel = isSuccess ? 'Sukces' : 'Błąd';
                        const timestamp = log.timestamp
                            ? new Date(log.timestamp).toLocaleString('pl-PL')
                            : '-';
                        const method = escapeHtml(log.method || 'GET');
                        const endpoint = escapeHtml(log.endpoint || '-');
                        const message = escapeHtml(log.message || log.error || log.details || '');
                        const ip = escapeHtml(log.ip || log.clientIp || '');

                        return `
                            <article class="api-log-card ${isSuccess ? 'success' : 'error'}">
                                <div class="api-log-status">
                                    <span></span>
                                    ${statusLabel}
                                </div>
                                <div class="api-log-main">
                                    <div class="api-log-endpoint">
                                        <strong>${method}</strong>
                                        <code>${endpoint}</code>
                                    </div>
                                    <div class="api-log-meta">
                                        <span>${timestamp}</span>
                                        ${ip ? `<span>IP: ${ip}</span>` : ''}
                                    </div>
                                    ${message ? `<p>${message}</p>` : ''}
                                </div>
                            </article>
                        `;
                    })
                    .join('')}
            </div>
        `;
    }

    // ===== DEPARTMENT CHAT MANAGEMENT (ADMIN) =====
    let departmentChatMessages = [];
    let chatGroups = {};
    let allChatUsers = [];
    let chatSocket = null;
    let editingGroupId = null;
    let chatStatsInterval = null;

    async function loadDepartmentChatData() {
        const table = document.getElementById('chatGroupsList');

        if (table)
            table.innerHTML =
                '<tr><td colspan="3" style="text-align:center; padding:1rem;">Ładowanie...</td></tr>';

        try {
            await Promise.all([loadChatGroupsAndUsers(), loadDepartmentChatHistory()]);

            initializeChatSocket();
            updateDepartmentChatStats();
            startChatStatsAutoRefresh();
        } catch (e) {
            console.error('Error loading department chat data:', e);
            showNotification('Błąd podczas ładowania danych czatu', 'error');
        }
    }

    async function loadChatGroupsAndUsers() {
        try {
            const resGroups = await fetch(`${SERVER_URL}/admin/chat/groups`);
            if (resGroups.ok) {
                chatGroups = await resGroups.json();
            } else {
                chatGroups = {};
            }

            const resUsers = await fetch(`${SERVER_URL}/api/auth/users`);
            if (resUsers.ok) {
                allChatUsers = await resUsers.json();
            } else {
                const resNickList = await fetch(`${SERVER_URL}/admin/ip-nick-list`);
                allChatUsers = resNickList.ok ? await resNickList.json() : [];
            }

            renderChatGroups();
        } catch (e) {
            console.error('Error loading chat groups/users:', e);
            if (table)
                table.innerHTML =
                    '<tr><td colspan="3" style="text-align:center; color:#ef4444;">Błąd ładowania danych</td></tr>';
        }
    }

    async function loadDepartmentChatHistory() {
        try {
            const response = await fetch(`${SERVER_URL}/admin/chat/history/global/global`);
            if (response.ok) {
                departmentChatMessages = await response.json();
            } else {
                departmentChatMessages = [];
            }
        } catch (e) {
            console.error('Error loading department chat history:', e);
            departmentChatMessages = [];
        }
    }

    function initializeChatSocket() {
        if (chatSocket && chatSocket.connected) return;

        if (typeof io !== 'undefined') {
            chatSocket = io(`${SERVER_URL}`);

            chatSocket.on('connect', () => {
                console.log('[Admin Chat] Socket connected');
                chatSocket.emit('admin_join');
            });

            chatSocket.on('global_message', (data) => {
                departmentChatMessages.push(data);
                updateDepartmentChatStats();
            });

            chatSocket.on('group_added', (groupData) => {
                chatGroups[groupData.id] = groupData;
                renderChatGroups();
                showNotification(`Nowa grupa utworzona: ${groupData.name}`, 'info');
            });

            chatSocket.on('group_updated', (groupData) => {
                chatGroups[groupData.id] = groupData;
                renderChatGroups();
            });

            chatSocket.on('online_users', (users) => {
                updateOnlineUsersCount(users);
            });

            chatSocket.on('disconnect', () => {
                console.log('[Admin Chat] Socket disconnected');
            });
        }
    }

    // Socket.io dla Projects API
    function initializeProjectsSocket() {
        if (projectsSocket && projectsSocket.connected) {
            console.log('[Admin Projects] Socket already connected');
            return;
        }

        if (typeof io !== 'undefined') {
            console.log('[Admin Projects] Initializing socket connection...');
            projectsSocket = io(`${SERVER_URL}`, { path: '/socket.io/' });

            projectsSocket.on('connect', () => {
                console.log('[Admin Projects] Socket connected, ID:', projectsSocket.id);
                projectsSocket.emit('page_presence', {
                    action: 'enter',
                    page: 'admin-projects',
                    tab: 'all',
                });
            });

            projectsSocket.on('connect_error', (err) => {
                console.error('[Admin Projects] Socket connection error:', err.message);
            });

            // Nasłuchuj na komentarze do zadań - odśwież listę zgłoszeń
            projectsSocket.on('projects_task_comment', (data) => {
                console.log('[Admin Projects] New comment on task:', data.taskId);
                // Odśwież listę zgłoszeń jeśli jesteśmy na zakładce reports
                const reportsTab = document.getElementById('reports-tab');
                if (reportsTab && reportsTab.classList.contains('active')) {
                    loadReports();
                }
            });

            projectsSocket.on('tickets_update', () => {
                if (currentTicketId) openTicketModal(currentTicketId);
            });

            projectsSocket.on('disconnect', () => {
                console.log('[Admin Projects] Socket disconnected');
            });
        }
    }

    function updateOnlineUsersCount(users) {
        const el = document.getElementById('activeUsersToday');
        if (el && users) {
            const onlineNow = users.length;
            const currentText = el.textContent;
            el.innerHTML = `${onlineNow} <span style="color:#22c55e; font-size:0.8em;">● online</span>`;
        }
    }

    function renderChatGroups() {
        const table = document.getElementById('chatGroupsList');
        if (!table) return;

        const list = Object.values(chatGroups);
        if (list.length === 0) {
            table.innerHTML =
                '<tr><td colspan="3" class="department-chat-groups-empty">Brak grup</td></tr>';
            return;
        }

        table.innerHTML = list
            .map((g) => {
                const memberCount = g.members ? g.members.length : 0;
                const memberPreview = g.members ? g.members.slice(0, 3).join(', ') : '';
                const moreMembers = memberCount > 3 ? ` +${memberCount - 3} więcej` : '';

                return `
            <tr class="chat-group-row">
                <td class="chat-group-name-cell">
                    <div class="chat-group-name">${escapeHtml(g.name || 'Bez nazwy')}</div>
                    <div class="chat-group-meta">${escapeHtml(g.id || '')}</div>
                    ${g.createdAt ? `<div class="chat-group-date">${new Date(g.createdAt).toLocaleDateString('pl-PL')}</div>` : ''}
                </td>
                <td class="chat-group-members-cell" title="${escapeHtml(memberPreview)}">
                    <span class="chat-group-count">
                        ${memberCount} osób
                    </span>
                    <span class="chat-group-members">${escapeHtml(memberPreview)}${moreMembers}</span>
                </td>
                <td class="chat-group-actions">
                    <button class="btn btn-sm btn-primary" onclick="openChatGroupModal('${g.id}')" title="Edytuj grupę">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04c.39-.39.39-1.02 0-1.41l-2.34-2.34c-.39-.39-1.02-.39-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z"/></svg>
                    </button>
                    <button class="btn btn-sm btn-danger" onclick="deleteChatGroup('${g.id}')" title="Usuń grupę">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/></svg>
                    </button>
                </td>
            </tr>
        `;
            })
            .join('');
    }

    function getDepartmentDisplayName(dept) {
        const names = {
            progi: 'Progi',
            admin: 'Administracja',
            zarzadca: 'Zarządca',
            unknown: 'Nieznany',
        };
        return names[dept?.toLowerCase()] || dept || 'Nieznany';
    }

    function updateDepartmentChatStats() {
        const totalEl = document.getElementById('totalDepartmentMessages');
        const activeEl = document.getElementById('activeUsersToday');
        const deptEl = document.getElementById('mostActiveDepartment');
        const lastEl = document.getElementById('lastMessageTime');

        const total = departmentChatMessages.length;
        if (totalEl) totalEl.textContent = total.toLocaleString('pl-PL');

        if (total > 0) {
            const sorted = [...departmentChatMessages].sort(
                (a, b) => (b.timestamp || 0) - (a.timestamp || 0),
            );
            const lastMsg = sorted[0];

            if (lastEl && lastMsg) {
                lastEl.textContent = new Date(lastMsg.timestamp).toLocaleString('pl-PL', {
                    month: '2-digit',
                    day: '2-digit',
                    hour: '2-digit',
                    minute: '2-digit',
                });
            }

            const today = new Date();
            today.setHours(0, 0, 0, 0);
            const todayUsers = new Set();
            departmentChatMessages.forEach((msg) => {
                if (new Date(msg.timestamp) >= today) {
                    todayUsers.add(msg.user || msg.sender);
                }
            });
            if (activeEl) activeEl.textContent = todayUsers.size;

            const deptCount = {};
            departmentChatMessages.forEach((msg) => {
                const dept = getDepartmentDisplayName(msg.department || msg.dept);
                deptCount[dept] = (deptCount[dept] || 0) + 1;
            });

            let maxDept = '-',
                maxCount = 0;
            Object.entries(deptCount).forEach(([dept, count]) => {
                if (count > maxCount) {
                    maxCount = count;
                    maxDept = dept;
                }
            });
            if (deptEl) deptEl.textContent = maxDept;
        } else {
            if (activeEl) activeEl.textContent = '0';
            if (deptEl) deptEl.textContent = '-';
            if (lastEl) lastEl.textContent = '-';
        }
    }

    function startChatStatsAutoRefresh() {
        if (chatStatsInterval) clearInterval(chatStatsInterval);
        chatStatsInterval = setInterval(() => {
            updateDepartmentChatStats();
        }, 60000);
    }

    function openChatGroupModal(groupId = null) {
        editingGroupId = groupId;
        const modal = document.getElementById('chatGroupModal');
        const title = document.getElementById('chatGroupModalTitle');
        const form = document.getElementById('chatGroupForm');
        const membersList = document.getElementById('chatGroupMembersList');

        if (!modal || !membersList) return;

        const currentMembers =
            groupId && chatGroups[groupId] ? chatGroups[groupId].members || [] : [];

        membersList.innerHTML = allChatUsers
            .map((u) => {
                const nick = u.username || u.nick || u;
                const dept = u.department || 'Nieznany';
                const checked = currentMembers.includes(nick) ? 'checked' : '';
                return `
            <label class="chat-member-option">
                <input type="checkbox" name="members" value="${escapeHtml(nick)}" ${checked}>
                <span class="chat-member-checkmark"></span>
                <span class="chat-member-info">
                    <span class="chat-member-name">${escapeHtml(nick)}</span>
                    <span class="chat-member-department">${escapeHtml(dept)}</span>
                </span>
            </label>
        `;
            })
            .join('');

        if (!membersList.innerHTML) {
            membersList.innerHTML = `
                <div class="chat-members-empty">
                    Brak użytkowników do wyboru
                </div>
            `;
        }

        if (groupId && chatGroups[groupId]) {
            title.textContent = 'Edytuj Grupę';
            form.elements.groupName.value = chatGroups[groupId].name || '';
        } else {
            title.textContent = 'Stwórz Nową Grupę';
            form.elements.groupName.value = '';
        }

        modal.classList.add('active');
        modal.style.display = 'flex';
    }

    function closeChatGroupModal() {
        const modal = document.getElementById('chatGroupModal');
        if (modal) {
            modal.classList.remove('active');
            modal.style.display = 'none';
        }
        editingGroupId = null;
    }

    async function handleChatGroupSubmit(e) {
        e.preventDefault();

        const formData = new FormData(e.target);
        const name = formData.get('groupName')?.trim();
        const members = [];
        e.target
            .querySelectorAll('input[name="members"]:checked')
            .forEach((cb) => members.push(cb.value));

        if (!name) {
            showNotification('Podaj nazwę grupy', 'error');
            return;
        }

        if (members.length < 2) {
            showNotification('Grupa musi mieć co najmniej 2 członków', 'error');
            return;
        }

        try {
            if (editingGroupId) {
                const res = await fetch(`${SERVER_URL}/admin/chat/groups/${editingGroupId}`, {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ name, members }),
                });

                if (res.ok) {
                    showNotification('Grupa zaktualizowana', 'success');
                    closeChatGroupModal();
                    await loadChatGroupsAndUsers();
                } else {
                    const err = await res.json();
                    throw new Error(err.error || 'Błąd aktualizacji');
                }
            } else {
                const res = await fetch(`${SERVER_URL}/admin/chat/groups`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ name, members }),
                });

                if (res.ok) {
                    showNotification('Grupa utworzona', 'success');
                    closeChatGroupModal();
                    await loadChatGroupsAndUsers();
                } else if (res.status === 501) {
                    showNotification('Tworzenie grup wymaga aktualizacji serwera', 'warning');
                } else {
                    const err = await res.json();
                    throw new Error(err.error || 'Błąd tworzenia');
                }
            }
        } catch (err) {
            console.error('Group submit error:', err);
            showNotification(err.message || 'Błąd operacji', 'error');
        }
    }

    const chatGroupFormEl = document.getElementById('chatGroupForm');
    if (chatGroupFormEl) {
        chatGroupFormEl.addEventListener('submit', handleChatGroupSubmit);
    }

    async function deleteChatGroup(id) {
        if (!id || !chatGroups[id]) return;

        const groupName = chatGroups[id].name || id;
        if (
            !(await confirm(
                `Czy na pewno usunąć grupę "${groupName}"? Historia wiadomości grupy zostanie zachowana.`,
            ))
        ) {
            return;
        }

        try {
            const res = await fetch(`${SERVER_URL}/admin/chat/groups/${id}`, { method: 'DELETE' });

            if (res.ok) {
                delete chatGroups[id];
                renderChatGroups();
                showNotification('Grupa usunięta', 'success');
            } else {
                throw new Error('Failed to delete');
            }
        } catch (e) {
            console.error('Delete group error:', e);
            showNotification('Błąd usuwania grupy', 'error');
        }
    }

    function escapeHtml(text) {
        if (!text) return '';
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }

    // Old duplicate ticket management code removed - now using the enhanced version above (DEPARTMENT_COLORS, renderTicketsByDepartment, etc.)

    // Helper to load employees for dropdown
    async function loadEmployeesForDepartment(department) {
        const select = document.getElementById('productAssignedTo');
        if (!select) return;

        select.innerHTML = '<option value="">[Brak]</option>';

        try {
            if (!productAssigneeUsers) {
                const response = await fetch(`${SERVER_URL}/api/auth/users`);
                productAssigneeUsers = response.ok ? await response.json() : [];
            }

            const normalizedDepartment = String(department || '').toLowerCase();
            const users = productAssigneeUsers
                .filter(
                    (user) =>
                        hasDepartmentAccess(user, normalizedDepartment) ||
                        String(user.department || '').toLowerCase() === 'administracja',
                )
                .sort((first, second) => first.username.localeCompare(second.username, 'pl'));

            users.forEach((user) => {
                const option = document.createElement('option');
                option.value = user.username;
                option.textContent = user.username;
                select.appendChild(option);
            });
        } catch (error) {
            console.error('Error loading product assignees:', error);
            showNotification('Błąd podczas ładowania użytkowników', 'error');
        }
    }

    // --- WRAPPERS FOR index.html ONCLICK HANDLERS ---
    window.sendTicketReply = function () {
        if (currentTicketId) sendAdminReply(currentTicketId);
    };

    window.updateTicketStatusFromModal = function () {
        const status = document.getElementById('modalTicketStatus').value;
        if (currentTicketId) updateTicketStatus(currentTicketId, status);
    };

    window.loadPrintJobsData = loadPrintJobsData;
    window.selectPrintJobsClient = selectPrintJobsClient;
    window.applyPrintJobsFilters = applyPrintJobsFilters;
    window.togglePrintJobColumnsPanel = togglePrintJobColumnsPanel;
    window.togglePrintJobColumn = togglePrintJobColumn;
    window.updatePrintJobStatus = updatePrintJobStatus;
    window.openDeletePrintClientModal = openDeletePrintClientModal;
    window.closeDeletePrintClientModal = closeDeletePrintClientModal;
    window.confirmDeletePrintClient = confirmDeletePrintClient;
    window.sendPrintJobTestMail = sendPrintJobTestMail;
    window.openChatGroupModal = openChatGroupModal;
    window.closeChatGroupModal = closeChatGroupModal;
    window.deleteChatGroup = deleteChatGroup;
    window.loadDepartmentChatData = loadDepartmentChatData;
    window.openProductModal = openProductModal;
    window.closeProductModal = closeProductModal;
    window.openReportModal = openReportModal;
    window.closeReportModal = closeReportModal;
    window.openNicknameModal = openNicknameModal;
    window.closeNicknameModal = closeNicknameModal;
    window.closeTicketDetailModal = closeTicketDetailModal;
    async function deleteTicket(ticketId) {
        if (
            !(await confirm(
                'Czy na pewno chcesz trwale usunąć to zgłoszenie? Tej operacji nie można cofnąć.',
            ))
        ) {
            return;
        }

        try {
            const response = await fetch(`${SERVER_URL}/api/tickets/${ticketId}`, {
                method: 'DELETE',
            });

            if (!response.ok) {
                const error = await response.json();
                throw new Error(error.error || 'Failed to delete');
            }

            showNotification('Zgłoszenie zostało usunięte', 'success');
            loadReports();
        } catch (error) {
            console.error('Error deleting ticket:', error);
            showNotification('Błąd podczas usuwania: ' + error.message, 'error');
        }
    }
    window.deleteTicket = deleteTicket;
})();
