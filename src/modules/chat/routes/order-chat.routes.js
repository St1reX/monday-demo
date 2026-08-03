const express = require('express');
const path = require('path');

const createOrderChatController = require('../controllers/order-chat.controller');

function setupOrderChatImageRoutes(app, { rootDir }) {
    const chatImagesDir = path.join(rootDir, 'data', 'uploads', 'order-chat', 'images');

    app.use('/dzialy/magazyn/czatzamowieniazdjecia', express.static(chatImagesDir));
    app.use('/data/order-chat/images', express.static(chatImagesDir));
}

function setupOrderChatRoutes(app, dependencies) {
    const controller = createOrderChatController(dependencies);

    setupOrderChatImageRoutes(app, dependencies);
    app.get('/api/magazyn/chat/unread-counts', controller.getUnreadCounts);
    app.get('/api/chat/orders', controller.getChatOrders);
}

module.exports = setupOrderChatRoutes;
