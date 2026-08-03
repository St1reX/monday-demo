const ACCESS_LEVELS = Object.freeze(['read', 'write', 'manage']);
const DEFAULT_ACCESS_LEVEL = 'read';
const GLOBAL_SCOPE = 'global';
const ALL_DEPARTMENTS = 'all';
const SUPER_ACCESS_USERNAMES = Object.freeze(['adam kopec', 'adam kopeć', 'admin', 'juryga']);

const DEFAULT_APP_MODULES = Object.freeze([
    { slug: 'orders', name: 'Zamowienia', description: 'Zamowienia produkcyjne i hurtowe', sortOrder: 10 },
    { slug: 'shortages', name: 'Braki', description: 'Braki i uzupelnienia produkcji', sortOrder: 20 },
    { slug: 'products', name: 'Produkty', description: 'Baza produktow, SKU i zalaczniki', sortOrder: 30 },
    { slug: 'warehouse', name: 'Magazyn', description: 'Statusy i widoki magazynowe', sortOrder: 40 },
    { slug: 'laser', name: 'Laser', description: 'Kolejka, statusy i historia lasera', sortOrder: 50 },
    { slug: 'admin-users', name: 'Uzytkownicy', description: 'Zarzadzanie uzytkownikami i dostepem', sortOrder: 60 },
    { slug: 'announcements', name: 'Ogloszenia', description: 'Ogloszenia i komunikaty', sortOrder: 70 },
    { slug: 'projects', name: 'Projekty', description: 'Zadania, projekty i przypisania', sortOrder: 80 },
    { slug: 'tickets', name: 'Zgloszenia', description: 'Zgloszenia uzytkownikow', sortOrder: 90 },
    { slug: 'chat', name: 'Czat', description: 'Czat dzialowy, prywatny i historia', sortOrder: 100 },
    { slug: 'print-jobs', name: 'Druk', description: 'Zlecenia druku i klienci drukarek', sortOrder: 110 },
]);

const BASELINE_DEPARTMENT_ACCESS = Object.freeze([
    { departmentSlug: 'progi', accessLevel: 'write' },
]);

const BASELINE_MODULE_ACCESS = Object.freeze([
    { moduleSlug: 'orders', accessLevel: 'write' },
    { moduleSlug: 'warehouse', accessLevel: 'write' },
    { moduleSlug: 'announcements', accessLevel: 'write' },
    { moduleSlug: 'chat', accessLevel: 'write' },
    { moduleSlug: 'shortages', accessLevel: 'write' },
    { moduleSlug: 'laser', accessLevel: 'write' },
    { moduleSlug: 'products', accessLevel: 'write' },
    { moduleSlug: 'tickets', accessLevel: 'write' },
    { moduleSlug: 'projects', accessLevel: 'write' },
]);

const LEGACY_MODULE_BY_DEPARTMENT = Object.freeze({
    laser: ['laser'],
    magazyn: ['warehouse'],
    warehouse: ['warehouse'],
    zarzadca: ['announcements'],
});

const DEPARTMENT_SCOPED_MODULES = Object.freeze([
    'orders',
    'shortages',
    'products',
    'print-jobs',
    'tickets',
    'chat',
]);

function normalizeAccessLevel(value, fallback = DEFAULT_ACCESS_LEVEL) {
    const normalized = String(value || '').trim().toLowerCase();
    return ACCESS_LEVELS.includes(normalized) ? normalized : fallback;
}

function normalizeSlug(value) {
    return String(value || '').trim().toLowerCase();
}

function normalizeUsernameForAccess(value) {
    return String(value || '')
        .trim()
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');
}

function isSuperAccessUsername(value) {
    const normalized = normalizeUsernameForAccess(value);
    return SUPER_ACCESS_USERNAMES.some((username) => normalizeUsernameForAccess(username) === normalized);
}

function splitLegacyDepartments(value) {
    return String(value || '')
        .split(',')
        .map((item) => normalizeSlug(item))
        .filter(Boolean);
}

function departmentScopeKey(departmentSlug) {
    return `department:${normalizeSlug(departmentSlug)}`;
}

module.exports = {
    ACCESS_LEVELS,
    ALL_DEPARTMENTS,
    BASELINE_DEPARTMENT_ACCESS,
    BASELINE_MODULE_ACCESS,
    DEFAULT_ACCESS_LEVEL,
    DEFAULT_APP_MODULES,
    DEPARTMENT_SCOPED_MODULES,
    GLOBAL_SCOPE,
    LEGACY_MODULE_BY_DEPARTMENT,
    SUPER_ACCESS_USERNAMES,
    departmentScopeKey,
    isSuperAccessUsername,
    normalizeAccessLevel,
    normalizeSlug,
    normalizeUsernameForAccess,
    splitLegacyDepartments,
};
