const express = require('express');

const createChatUploadController = require('../controllers/chat-upload.controller');

function setupChatUploadRoutes(app, { chatUploadsDir, uploadChatImage }) {
    const controller = createChatUploadController({ chatUploadsDir });

    app.use('/uploads/chat', express.static(chatUploadsDir));
    app.post('/api/chat/upload', uploadChatImage.single('image'), controller.uploadImage);
}

module.exports = setupChatUploadRoutes;
