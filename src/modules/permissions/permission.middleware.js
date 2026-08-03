const {
    hasUserDepartmentAccess,
    hasUserModuleAccess,
} = require('./access.service');

function readPathValue(source, path) {
    if (!source || !path) return null;
    return String(path)
        .split('.')
        .reduce((current, key) => (current && current[key] !== undefined ? current[key] : null), source);
}

function resolveDepartment(req, options = {}) {
    if (typeof options.department === 'function') return options.department(req);
    if (options.department) return options.department;
    if (options.departmentParam) return req.params?.[options.departmentParam];
    if (options.departmentQuery) return readPathValue(req.query, options.departmentQuery);
    if (options.departmentBody) return readPathValue(req.body, options.departmentBody);
    return null;
}

function resolveLevel(req, options = {}) {
    if (options.level) return options.level;
    if (typeof options.levelByMethod === 'function') return options.levelByMethod(req);
    return req.method === 'GET' || req.method === 'HEAD' ? 'read' : 'write';
}

function normalizeModuleSlugs(moduleSlugs, req) {
    const resolvedModuleSlugs = typeof moduleSlugs === 'function' ? moduleSlugs(req) : moduleSlugs;
    return Array.isArray(resolvedModuleSlugs) ? resolvedModuleSlugs : [resolvedModuleSlugs];
}

function requirePrivilege(moduleSlugs, options = {}) {
    return (req, res, next) => {
        const user = req.session?.user;
        if (!user) return res.status(401).json({ error: 'Unauthorized' });

        const requiredLevel = resolveLevel(req, options);
        const departmentSlug = resolveDepartment(req, options);
        const requiredModules = normalizeModuleSlugs(moduleSlugs, req);

        const hasRequiredModuleAccess = requiredModules.some((moduleSlug) =>
            hasUserModuleAccess(user, moduleSlug, requiredLevel, departmentSlug),
        );

        if (!hasRequiredModuleAccess) {
            return res.status(403).json({
                error: 'Access denied. Missing module permission.',
                module: requiredModules[0],
                modules: requiredModules,
                level: requiredLevel,
            });
        }

        next();
    };
}

function requireDepartment(options = {}) {
    return (req, res, next) => {
        const user = req.session?.user;
        if (!user) return res.status(401).json({ error: 'Unauthorized' });

        const departmentSlug = resolveDepartment(req, options);
        if (!departmentSlug) return next();

        const requiredLevel = options.departmentLevel || resolveLevel(req, options);
        if (hasUserDepartmentAccess(user, departmentSlug, requiredLevel)) return next();

        return res.status(403).json({
            error: 'Access denied. Missing department permission.',
            department: departmentSlug,
            level: requiredLevel,
        });
    };
}

module.exports = {
    requireDepartment,
    requirePrivilege,
};
