const fs = require('fs');
const path = require('path');

function ensureDirectory(directoryPath) {
    if (!fs.existsSync(directoryPath)) {
        fs.mkdirSync(directoryPath, { recursive: true });
    }
}

function createUploadDirectories(rootDir) {
    const uploadsDir = path.join(rootDir, 'data', 'uploads');
    const directories = {
        dxfProgiDir: path.join(uploadsDir, 'products', 'progi', 'dxf'),
        productinfophotoProgiDir: path.join(
            uploadsDir,
            'products',
            'progi',
            'manufacturing',
        ),
        bolmazdjProgiDir: path.join(uploadsDir, 'products', 'progi', 'product-photos'),
        chatUploadsDir: path.join(uploadsDir, 'chat'),
        printJobUploadsDir: path.join(uploadsDir, 'print-jobs'),
        taskCommentUploadsDir: path.join(uploadsDir, 'project-comments'),
    };

    ensureDirectory(directories.dxfProgiDir);
    ensureDirectory(directories.productinfophotoProgiDir);
    ensureDirectory(directories.bolmazdjProgiDir);
    ensureDirectory(directories.chatUploadsDir);
    ensureDirectory(directories.printJobUploadsDir);
    ensureDirectory(directories.taskCommentUploadsDir);

    return directories;
}

module.exports = createUploadDirectories;
