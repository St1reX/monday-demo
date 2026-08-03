(function initializeDepartmentContext() {
    if (window.AppDepartments) return;

    const FALLBACK_DEPARTMENTS = [
        { slug: 'progi', name: 'Progi', shortcut: 'P' },
        { slug: 'blotniki', name: 'Blotniki', shortcut: 'B' },
        { slug: 'ss', name: 'SS', shortcut: 'S' },
        { slug: 'opaski', name: 'Opaski', shortcut: 'O' },
    ];

    function normalize(value) {
        return String(value || '').trim().toLowerCase();
    }

    function normalizeShortcut(value) {
        return String(value || '').trim().toUpperCase();
    }

    function normalizeDepartment(department) {
        const slug = normalize(department?.slug || department?.id);
        if (!slug) return null;
        return {
            id: department.id || slug,
            slug,
            name: department.name || department.label || slug,
            label: department.label || department.name || slug,
            shortcut: normalizeShortcut(department.shortcut) || slug.slice(0, 1).toUpperCase(),
        };
    }

    function loadDepartmentsSync() {
        try {
            const xhr = new XMLHttpRequest();
            xhr.open('GET', '/api/departments', false);
            xhr.send();
            if (xhr.status >= 200 && xhr.status < 300) {
                const departments = JSON.parse(xhr.responseText);
                if (Array.isArray(departments) && departments.length) return departments;
            }
        } catch (error) {
            console.warn('[Departments] Falling back to bundled department metadata:', error);
        }
        return FALLBACK_DEPARTMENTS;
    }

    const departments = loadDepartmentsSync().map(normalizeDepartment).filter(Boolean);
    const bySlug = new Map(departments.map((department) => [department.slug, department]));
    const byShortcut = new Map(departments.map((department) => [normalize(department.shortcut), department]));

    function resolve(value) {
        const normalized = normalize(value);
        if (!normalized) return null;
        return bySlug.get(normalized) || byShortcut.get(normalized) || null;
    }

    function pathDepartment() {
        const parts = window.location.pathname.split('/').filter(Boolean);
        return parts.length >= 2 ? resolve(parts[parts.length - 2]) : null;
    }

    function current({ fallback = 'progi' } = {}) {
        const params = new URLSearchParams(window.location.search);
        return resolve(params.get('dept')) || pathDepartment() || resolve(fallback) || departments[0] || null;
    }

    function applyCurrentGlobals(options = {}) {
        const department = current(options);
        if (!department) return null;
        window.DEPARTMENT_SLUG = department.slug;
        window.DEPARTMENT_LABEL = department.label;
        window.DEPARTMENT_SHORTCUT = department.shortcut;
        window.DEPARTMENT_BASE_PATH = `/dzialy/${department.slug}`;
        window.IS_PRIMARY_ORDERS_DEPARTMENT = department.slug === 'progi';
        return department;
    }

    function canonicalizeDepartmentParam(department = current()) {
        if (!department?.shortcut) return;
        const params = new URLSearchParams(window.location.search);
        if (params.get('dept') === department.shortcut) return;
        params.set('dept', department.shortcut);
        window.location.replace(`${window.location.pathname}?${params.toString()}${window.location.hash}`);
    }

    window.AppDepartments = {
        all: () => [...departments],
        applyCurrentGlobals,
        canonicalizeDepartmentParam,
        current,
        resolve,
    };
})();
