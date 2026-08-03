const LEGACY_ASSIGNEE_MAP = new Map([
    ['juryga', 'juryga'],
    ['linia', 'Linia'],
    ['krzysztof stach', 'admin'],
    ['a.k', 'Adam Kopeć'],
    ['iwonabukowiec', 'iwonabukowiec'],
    ['inne', 'Adam Kopeć'],
    ['p.b', 'Patryk'],
    ['krzysiek chełmecki', 'Krzysiek Chełmecki'],
    ['laser', 'Laser'],
    ['krzysiek', 'Krzysiek Chełmecki'],
    ['admin', 'admin'],
    ['dawid pławecki', 'Adam Kopeć'],
    ['łukasz03', 'łukasz03'],
    ['patryk', 'Patryk'],
    ['adam', 'Adam Kopeć'],
    ['gilotyna', 'Gilotyna'],
    ['sfilipek', 'Adam Kopeć'],
    ['adam kopeć', 'Adam Kopeć'],
]);

function normalizeText(value) {
    if (value === null || value === undefined) return null;
    const normalized = String(value).trim();
    return normalized.length ? normalized : null;
}

function normalizeLookup(value) {
    return normalizeText(value)?.toLowerCase() || null;
}

function mapLegacyAssignee(value) {
    const normalized = normalizeText(value);
    if (!normalized) return null;

    return LEGACY_ASSIGNEE_MAP.get(normalizeLookup(normalized)) || normalized;
}

function getProductAssigneeName(product) {
    if (!product) return '';
    if (typeof product.assignedTo === 'string') return product.assignedTo || '';
    return product.assignedTo?.username || '';
}

async function getProductAssigneeData(prisma, value) {
    const username = mapLegacyAssignee(value);
    if (!username) return { assignedToId: null };

    const user = await prisma.appUser.findUnique({
        where: { username },
        select: { id: true },
    });

    if (!user) throw new Error(`App user not found for product assignee: ${username}`);
    return { assignedToId: user.id };
}

module.exports = {
    getProductAssigneeData,
    getProductAssigneeName,
    mapLegacyAssignee,
};
