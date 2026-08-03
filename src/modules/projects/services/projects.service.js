function createProjectsService({ db }) {
    const { appUser, projectCategory } = db.prisma;

    function toCategoryResponse(category) {
        return {
            id: category.id,
            name: category.name,
            icon: category.icon,
            user_id: category.userId,
            created_at: category.createdAt,
            creator_name: category.user?.username || null,
        };
    }

    function getUsers(callback) {
        appUser.findMany({
            orderBy: { username: 'asc' },
            select: { id: true, username: true, avatar: true },
        }).then((users) => callback(null, users)).catch(callback);
    }

    function getCategories(userId, callback) {
        projectCategory.findMany({
            where: {
                OR: [
                    { userId: null },
                    { userId: Number(userId) },
                ],
            },
            include: {
                user: { select: { username: true } },
            },
            orderBy: { name: 'asc' },
        }).then((categories) => {
            callback(null, categories.map(toCategoryResponse));
        }).catch(callback);
    }

    return { getCategories, getUsers };
}

module.exports = createProjectsService;
