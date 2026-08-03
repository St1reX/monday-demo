const path = require('path');

function createChatUploadController({ chatUploadsDir }) {
    function uploadImage(req, res) {
        try {
            if (!req.file) {
                return res.status(400).json({ error: 'Brak pliku do przesłania' });
            }

            const relativePath = path.relative(chatUploadsDir, req.file.path).replace(/\\/g, '/');
            const fileUrl = `/uploads/chat/${relativePath}`;

            res.json({
                success: true,
                url: fileUrl,
                filename: req.file.filename,
                size: req.file.size,
            });
        } catch (error) {
            console.error('[Chat Upload] Error:', error);
            res.status(500).json({ error: 'Błąd podczas przesyłania pliku' });
        }
    }

    return {
        uploadImage,
    };
}

module.exports = createChatUploadController;
