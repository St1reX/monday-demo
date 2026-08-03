function createChatInitPayload({
    clientIp,
    groups = {},
    groupUnreadCounts = {},
    identity,
    onlineUsers,
    privateUnreadCounts = {},
}) {
    return {
        groupRooms: Object.keys(groups).map((groupId) => `group_${groupId}`),
        payload: {
            ip: clientIp,
            identity,
            privateReadPositions: {},
            groups,
            groupReadPositions: {},
            privateUnreadCounts,
            groupUnreadCounts,
            onlineUsers: Array.from(onlineUsers),
        },
    };
}

module.exports = {
    createChatInitPayload,
};
