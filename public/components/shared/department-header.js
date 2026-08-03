(function () {
    'use strict';

    const ACCESS_LEVELS = ['read', 'write', 'manage'];

    function resolveDepartmentSlug(value) {
        return window.AppDepartments?.resolve?.(value)?.slug || null;
    }

    function getDepartmentContext() {
        const params = new URLSearchParams(window.location.search);
        const queryDepartment = resolveDepartmentSlug(params.get('dept'));
        const pathDepartment = resolveDepartmentSlug(
            window.location.pathname.split('/').filter(Boolean).slice(-2, -1)[0],
        );
        const slug = window.DEPARTMENT_SLUG || queryDepartment || pathDepartment || 'progi';
        const config = window.AppDepartments?.resolve?.(slug) || {
            slug,
            label: slug,
            shortcut: slug.slice(0, 1).toUpperCase(),
        };

        return {
            slug: config.slug || slug,
            label: window.DEPARTMENT_LABEL || config.label,
            shortcut: window.DEPARTMENT_SHORTCUT || config.shortcut,
            basePath: `/dzialy/${config.slug || slug}`,
        };
    }

    function levelRank(level) {
        const index = ACCESS_LEVELS.indexOf(String(level || 'read').toLowerCase());
        return index === -1 ? 0 : index;
    }

    function hasAccessLevel(actual, required) {
        return levelRank(actual) >= levelRank(required);
    }

    function hasModuleAccess(user, moduleSlug, departmentSlug, requiredLevel = 'read') {
        if (!user) return false;
        if (user.department === 'all') return true;
        const expectedScope = `department:${departmentSlug}`;

        return (user.access?.modules || []).some((access) => {
            if (access.moduleSlug !== moduleSlug) return false;
            if (!hasAccessLevel(access.accessLevel, requiredLevel)) return false;
            return !access.scopeKey || access.scopeKey === 'global' || access.scopeKey === expectedScope;
        });
    }

    function waitForUser() {
        if (window.currentUser) return Promise.resolve(window.currentUser);
        if (window.auth?.user) return Promise.resolve(window.auth.user);

        return fetch('/api/auth/me')
            .then((response) => (response.ok ? response.json() : null))
            .then((data) => data?.user || null)
            .catch(() => null);
    }

    function escapeHtml(value) {
        return String(value || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function icon(name) {
        return `<i data-lucide="${name}"></i>`;
    }

    function navLink({ id, href, iconName, label, active, className = '', style = '', badgeHtml = '' }) {
        return `
            <a href="${href}" class="nav-link${active ? ' active' : ''}${className ? ` ${className}` : ''}" id="${id}"${style ? ` style="${style}"` : ''}>
                ${icon(iconName)} ${label}${badgeHtml}
            </a>
        `;
    }

    function applyAccess(link, allowed) {
        if (!link || allowed) return;
        link.classList.add('disabled');
        link.setAttribute('aria-disabled', 'true');
        link.dataset.originalHref = link.getAttribute('href') || '';
        link.href = 'javascript:void(0)';
        link.title = 'Brak dostępu';
        link.addEventListener('click', (event) => {
            event.preventDefault();
            event.stopPropagation();
        });
    }

    function resolveReturnUrlParam() {
        const params = new URLSearchParams(window.location.search);
        const returnUrl = params.get(window.AppNavigation?.returnUrlParam || 'returnUrl');
        if (!returnUrl) return null;

        try {
            const url = new URL(returnUrl, window.location.origin);
            if (url.origin !== window.location.origin) return null;
            return `${url.pathname}${url.search}${url.hash}`;
        } catch (error) {
            return null;
        }
    }

    function resolveBackHref(context, target) {
        if (target.dataset.backHref) return target.dataset.backHref;

        const returnUrl = resolveReturnUrlParam();
        if (returnUrl) return returnUrl;

        const path = window.location.pathname;
        const params = new URLSearchParams(window.location.search);
        const orderId = params.get('id');

        if (path.includes('/dzialy/magazyn/warehouse-pallets.html') && orderId) {
            return `/dzialy/magazyn/warehouse-order-detail.html?id=${encodeURIComponent(orderId)}`;
        }

        if (path.includes('/dzialy/magazyn/warehouse-order-detail.html')) {
            return '/dzialy/magazyn/warehouse-orders.html';
        }

        if (
            path.includes('/dzialy/laser/') ||
            path.includes('/dzialy/magazyn/') ||
            path.includes('/dzialy/ogloszenia/') ||
            path.includes('/dzialy/projekty/')
        ) {
            return '/dzialy/index.html';
        }

        if (path.endsWith(`${context.basePath}/menu.html`)) {
            return '/dzialy/index.html';
        }

        return `${context.basePath}/menu.html?dept=${encodeURIComponent(context.shortcut)}`;
    }

    function injectStyles() {
        if (document.getElementById('department-header-styles')) return;
        const style = document.createElement('style');
        style.id = 'department-header-styles';
        style.textContent = `
            .header[data-department-header] {
                background: var(--glass-bg, rgba(255, 255, 255, 0.85));
                backdrop-filter: blur(16px);
                -webkit-backdrop-filter: blur(16px);
                border-bottom: 2px solid var(--glass-border, rgba(255, 255, 255, 0.4));
                padding: 1rem 2rem;
                position: sticky;
                top: 0;
                z-index: 100;
                margin-bottom: 2rem;
                box-shadow: 0 4px 20px -5px rgba(0, 0, 0, 0.05);
            }

            .header[data-department-header] .header-content {
                display: flex;
                justify-content: space-between;
                align-items: center;
                max-width: 1440px;
                margin: 0 auto;
                gap: 1rem;
            }

            .header[data-department-header] .nav-group {
                display: flex;
                gap: 0.75rem;
                align-items: center;
                justify-content: flex-end;
                flex-wrap: wrap;
            }

            .header[data-department-header] .nav-link {
                display: flex;
                align-items: center;
                gap: 0.5rem;
                padding: 0.625rem 1rem;
                border-radius: var(--radius-md, 0.75rem);
                font-weight: 600;
                font-size: 0.85rem;
                color: var(--slate-600, #475569);
                transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
                border: 1px solid transparent;
                background: none;
                text-decoration: none;
                cursor: pointer;
                position: relative;
                white-space: nowrap;
            }

            .header[data-department-header] .nav-link:hover {
                background: var(--slate-100, #f1f5f9);
                color: var(--primary, #6366f1);
            }

            .header[data-department-header] .nav-link.active {
                background: rgba(99, 102, 241, 0.16);
                color: var(--primary, #6366f1);
                border-color: rgba(99, 102, 241, 0.35);
                box-shadow: inset 0 0 0 1px rgba(99, 102, 241, 0.12);
            }

            .header[data-department-header] .page-title {
                font-family: 'Outfit', 'Inter', system-ui, sans-serif;
                font-size: 1.6rem;
                font-weight: 800;
                background: linear-gradient(135deg, var(--slate-900, #0f172a) 0%, var(--slate-700, #334155) 100%);
                -webkit-background-clip: text;
                background-clip: text;
                -webkit-text-fill-color: transparent;
                margin: 0;
                display: flex;
                align-items: center;
                gap: 0.75rem;
                white-space: nowrap;
            }

            .header[data-department-header] .nav-link.disabled {
                opacity: 0.45;
                cursor: not-allowed;
                filter: grayscale(0.75);
            }

            .header[data-department-header] .nav-link.disabled:hover {
                background: none;
                color: var(--slate-600, #475569);
                transform: none;
            }

            @media (max-width: 900px) {
                .header[data-department-header] {
                    padding: 1rem;
                }

                .header[data-department-header] .header-content {
                    align-items: flex-start;
                    flex-direction: column;
                }

                .header[data-department-header] .nav-group {
                    justify-content: flex-start;
                    overflow-x: auto;
                    width: 100%;
                    flex-wrap: nowrap;
                    padding-bottom: 0.35rem;
                }
            }
        `;
        document.head.appendChild(style);
    }

    function renderHeader(target) {
        const context = getDepartmentContext();
        const activePage = target.dataset.activePage || 'dashboard';
        const navVariant = target.dataset.navVariant || activePage;
        const dashboardId = target.dataset.dashboardId || 'nav-dashboard';
        const titleIcon = target.dataset.titleIcon || 'layers';
        const title = target.dataset.title || context.label;
        const isProgi = context.slug === 'progi';

        const href = {
            back: resolveBackHref(context, target),
            dashboard: `${context.basePath}/menu.html?dept=${context.shortcut}`,
            braki: `${context.basePath}/braki.html?dept=${context.shortcut}`,
            blachy: '/dzialy/progi/blachy.html?dept=P',
            grafik: `${context.basePath}/grafik.html?dept=${context.shortcut}`,
            archive: `${context.basePath}/archive.html`,
            brakiArchive: `${context.basePath}/braki_archive.html`,
            announcements: '/dzialy/ogloszenia/ogloszenia.html',
            projects: '/dzialy/projekty/projekty.html',
            laser: '/dzialy/laser/index.html',
            warehouse: '/dzialy/magazyn/warehouse-orders.html',
        };

        target.innerHTML = `
            <div class="header-content">
                <h1 class="page-title">${icon(titleIcon)} <span id="departmentTitle">${escapeHtml(title)}</span></h1>
                <nav class="nav-group">
                    ${navLink({ id: 'nav-back', href: href.back, iconName: 'arrow-left', label: 'Wróć' })}
                    ${
                        navVariant === 'global'
                            ? `
                                ${navLink({
                                    id: 'nav-announcements',
                                    href: href.announcements,
                                    iconName: 'megaphone',
                                    label: 'Ogłoszenia',
                                    active: activePage === 'announcements',
                                })}
                                ${navLink({
                                    id: 'nav-projects',
                                    href: href.projects,
                                    iconName: 'clipboard-list',
                                    label: 'Projekty',
                                    active: activePage === 'projects',
                                })}
                                ${navLink({
                                    id: 'nav-warehouse',
                                    href: href.warehouse,
                                    iconName: 'warehouse',
                                    label: 'Magazyn',
                                    active: activePage === 'warehouse',
                                })}
                                ${navLink({
                                    id: 'nav-archive',
                                    href: href.archive,
                                    iconName: 'archive',
                                    label: 'Archiwum',
                                    active: activePage === 'archive',
                                })}
                                ${navLink({
                                    id: 'nav-braki-archive',
                                    href: href.brakiArchive,
                                    iconName: 'archive',
                                    label: 'Braki Archiwum',
                                    active: activePage === 'braki-archive',
                                })}
                            `
                            : navVariant === 'warehouse'
                              ? ''
                              : `
                                ${navLink({
                                    id: dashboardId,
                                    href: href.dashboard,
                                    iconName: 'layout-dashboard',
                                    label: 'Dashboard',
                                    active: activePage === 'dashboard',
                                })}
                                ${navLink({
                                    id: 'nav-braki',
                                    href: href.braki,
                                    iconName: 'shopping-cart',
                                    label: 'Braki',
                                    active: activePage === 'braki',
                                    style: 'color: #f97316',
                                })}
                                ${
                                    isProgi
                                        ? navLink({
                                              id: 'nav-blachy',
                                              href: href.blachy,
                                              iconName: 'cog',
                                              label: 'Wałki Blachy',
                                              active: activePage === 'blachy',
                                              className: 'nav-progi-only',
                                          })
                                        : ''
                                }
                                ${navLink({
                                    id: 'nav-grafik',
                                    href: href.grafik,
                                    iconName: 'calendar',
                                    label: 'Grafik',
                                    active: activePage === 'grafik',
                                })}
                                ${navLink({
                                    id: 'nav-archive',
                                    href: href.archive,
                                    iconName: 'archive',
                                    label: 'Archiwum',
                                    active: activePage === 'archive',
                                })}
                                ${navLink({
                                    id: 'nav-braki-archive',
                                    href: href.brakiArchive,
                                    iconName: 'archive',
                                    label: 'Braki Archiwum',
                                    active: activePage === 'braki-archive',
                                })}
                            `
                    }
                    ${navLink({
                        id: 'nav-laser',
                        href: href.laser,
                        iconName: 'zap',
                        label: 'Laser',
                        active: activePage === 'laser',
                    })}
                    ${
                        navVariant === 'warehouse' || navVariant === 'global'
                            ? ''
                            : navLink({
                                  id: 'nav-warehouse',
                                  href: href.warehouse,
                                  iconName: 'warehouse',
                                  label: 'Magazyn',
                                  active: activePage === 'warehouse',
                              })
                    }
                </nav>
            </div>
        `;

        waitForUser().then((user) => {
            const canUseOrders = hasModuleAccess(user, 'orders', context.slug);
            const canUseShortages = hasModuleAccess(user, 'shortages', context.slug);

            [dashboardId, 'nav-grafik', 'nav-archive'].forEach((id) =>
                applyAccess(document.getElementById(id), canUseOrders),
            );
            ['nav-braki', 'nav-braki-archive'].forEach((id) =>
                applyAccess(document.getElementById(id), canUseShortages),
            );
            applyAccess(document.getElementById('nav-blachy'), canUseOrders && hasModuleAccess(user, 'products', 'progi'));
            applyAccess(document.getElementById('nav-announcements'), hasModuleAccess(user, 'announcements', context.slug));
            applyAccess(document.getElementById('nav-projects'), hasModuleAccess(user, 'projects', context.slug));
            applyAccess(document.getElementById('nav-laser'), hasModuleAccess(user, 'laser', context.slug));
            applyAccess(document.getElementById('nav-warehouse'), hasModuleAccess(user, 'warehouse', context.slug));
        });

        if (window.lucide?.createIcons) window.lucide.createIcons();
    }

    function init() {
        injectStyles();
        document.querySelectorAll('[data-department-header]').forEach(renderHeader);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
