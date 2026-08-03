const fs = require('fs');
const path = require('path');
const {
    getProductAssigneeData,
    getProductAssigneeName,
} = require('../product-assignee.mapper');

async function getUniqueFilename(directory, filename) {
    const ext = path.extname(filename);
    const name = path.basename(filename, ext);
    let finalName = filename;
    let counter = 1;

    while (true) {
        try {
            await fs.promises.access(path.join(directory, finalName));
            finalName = `${name}(${counter})${ext}`;
            counter++;
        } catch (error) {
            if (error.code === 'ENOENT') return finalName;
            throw error;
        }
    }
}

function serviceError(message, cause, status) {
    const error = new Error(message);
    error.cause = cause;
    if (status) error.status = status;
    return error;
}

function productSkuConflictError(skuCode) {
    return serviceError(
        `Produkt z SKU ${skuCode} już istnieje. SKU jest teraz unikalne globalnie, niezależnie od działu.`,
        null,
        409,
    );
}

function getOriginalUploadFilename(file) {
    const fallbackName = file.filename || 'plik.png';
    return path.basename(String(file.originalname || fallbackName).trim() || fallbackName);
}

function createProductsService({ baseDir, db }) {
    let productWriteQueue = Promise.resolve();
    const progiUploadsDir = path.join(baseDir, 'data', 'uploads', 'products', 'progi');
    const departmentShortcutMap = {
        P: 'progi',
        B: 'blotniki',
        S: 'ss',
        O: 'opaski',
    };
    const productPhotoExtensions = ['.png', '.jpg', '.jpeg', '.webp'];

    function normalizeStringArray(value) {
        return Array.isArray(value) ? value.filter((item) => typeof item === 'string' && item.trim()) : [];
    }

    function uniqueStringArray(values) {
        return [...new Set(
            values
                .filter((item) => typeof item === 'string')
                .map((item) => item.trim())
                .filter(Boolean),
        )];
    }

    function getExistingProductPhotoPaths(product) {
        const paths = [];
        if (typeof product.imagePath === 'string' && product.imagePath.trim()) {
            paths.push(product.imagePath.trim());
        }

        const sourceDetails = product.sourceDetails && typeof product.sourceDetails === 'object'
            ? product.sourceDetails
            : {};
        const productPhotos = normalizeStringArray(sourceDetails.productPhotos);
        paths.push(...productPhotos);

        if (paths.length > 0) return uniqueStringArray(paths);

        const departmentSlug = product.department?.slug || '';
        if (departmentSlug !== 'progi') return [];

        return productPhotoExtensions
            .map((extension) => ({
                filePath: path.join(progiUploadsDir, 'product-photos', `${product.skuCode}${extension}`),
                publicPath: `/dzialy/progi/bolmazdj/${product.skuCode}${extension}`,
            }))
            .filter((photo) => fs.existsSync(photo.filePath))
            .map((photo) => photo.publicPath);
    }

    function toLegacyProduct(product) {
        const sourceDetails = product.sourceDetails && typeof product.sourceDetails === 'object'
            ? { ...product.sourceDetails }
            : {};
        sourceDetails.productPhotos = getExistingProductPhotoPaths(product);

        return {
            SKU: product.skuCode,
            Model: product.model,
            'szt.': product.dimension || '',
            Waga: product.weightKg || 0,
            imagePath: product.imagePath || '',
            assignedTo: getProductAssigneeName(product),
            ss: product.isSs,
            Wytwarzanie: product.manufacturing || undefined,
            sourceDetails,
        };
    }

    function discardUploadedFiles(files) {
        const uploadedFiles = Object.values(files || {}).flat();
        return Promise.all(
            uploadedFiles
                .filter((file) => file.path)
                .map((file) => fs.promises.unlink(file.path).catch(() => undefined)),
        );
    }

    function discardSavedFiles(files) {
        return Promise.all(files.map((filePath) => fs.promises.unlink(filePath).catch(() => undefined)));
    }

    function ensureNewProductDirs() {
        const newProductDirs = [
            path.join(progiUploadsDir, 'dxf'),
            path.join(progiUploadsDir, 'product-photos'),
            path.join(progiUploadsDir, 'manufacturing'),
        ];

        newProductDirs.forEach((dir) => {
            if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
        });
    }

    function resolveDepartmentSlug(department) {
        const normalizedDepartment = String(department || '').trim();
        if (!normalizedDepartment) return null;
        const upperDepartment = normalizedDepartment.toUpperCase();
        return departmentShortcutMap[upperDepartment] || normalizedDepartment.toLowerCase();
    }

    async function getDepartment(department) {
        const departmentSlug = resolveDepartmentSlug(department);
        if (!departmentSlug) return null;
        return db.prisma.department.findUnique({
            where: { slug: departmentSlug },
            select: { id: true, slug: true, name: true, shortcut: true },
        });
    }

    function getProductDepartments(callback) {
        db.prisma.department.findMany({
            where: { active: 1 },
            select: { slug: true, name: true, shortcut: true },
            orderBy: [{ name: 'asc' }],
        }).then((departments) => {
            callback(null, departments.map((department) => ({
                id: department.slug,
                slug: department.slug,
                name: department.name,
                shortcut: department.shortcut || '',
            })));
        }).catch((error) => {
            console.error('Error fetching product departments:', error);
            callback(serviceError('Internal server error: ' + error.message, error));
        });
    }

    async function getProductsFromDatabase(query) {
        const searchText = String(query?.q || '').trim();
        const searchField = String(query?.field || '').trim().toLowerCase();
        const page = Number.parseInt(query?.page, 10);
        const limit = Number.parseInt(query?.limit, 10);
        const hasPagination = Number.isFinite(page) && page > 0;
        const currentPage = hasPagination ? page : 1;
        const take = Number.isFinite(limit) && limit > 0 ? Math.min(limit, 100) : hasPagination ? 20 : undefined;
        const skip = hasPagination && take ? (currentPage - 1) * take : undefined;

        const productWhere = {};
        const departmentSlug = resolveDepartmentSlug(query?.dept || query?.department);
        if (departmentSlug) {
            const department = await getDepartment(departmentSlug);
            if (!department) {
                return hasPagination
                    ? { products: [], total: 0, page: currentPage, limit: take || 20, totalPages: 0 }
                    : [];
            }
            productWhere.departmentId = department.id;
        }

        if (searchText) {
            const searchFilter = { contains: searchText, mode: 'insensitive' };
            if (searchField === 'sku') {
                productWhere.skuCode = searchFilter;
            } else if (searchField === 'name' || searchField === 'model') {
                productWhere.model = searchFilter;
            } else {
                productWhere.OR = [
                    { skuCode: searchFilter },
                    { model: searchFilter },
                ];
            }
        }

        const findManyQuery = {
            where: productWhere,
            include: {
                department: { select: { slug: true } },
                assignedTo: { select: { username: true } },
            },
            orderBy: [{ departmentId: 'asc' }, { model: 'asc' }],
            ...(take ? { take } : {}),
            ...(skip !== undefined ? { skip } : {}),
        };

        if (!hasPagination) return db.prisma.product.findMany(findManyQuery);

        const [products, total] = await Promise.all([
            db.prisma.product.findMany(findManyQuery),
            db.prisma.product.count({ where: productWhere }),
        ]);

        return {
            products,
            total,
            page: currentPage,
            limit: take,
            totalPages: Math.ceil(total / take),
        };
    }

    function getProducts(query, callback) {
        const toProductResponse = (product) => ({
            id: product.skuCode,
            name: product.model || '',
            imagePath: product.imagePath || '',
            weight: product.weightKg || 0,
            category: product.department?.slug || '',
            details: toLegacyProduct(product),
        });

        getProductsFromDatabase(query).then((result) => {
            if (Array.isArray(result)) {
                callback(null, result.map(toProductResponse));
                return;
            }

            callback(null, {
                products: result.products.map(toProductResponse),
                total: result.total,
                page: result.page,
                limit: result.limit,
                totalPages: result.totalPages,
            });
        }).catch((error) => {
            console.error('Error fetching products:', error);
            callback(serviceError('Internal server error: ' + error.message, error));
        });
    }

    function getDepartmentProductPaths(department) {
        const departmentSlug = resolveDepartmentSlug(department);
        if (departmentSlug !== 'progi') return null;

        return {
            dxfDir: path.join(progiUploadsDir, 'dxf'),
            productPhotoDir: path.join(progiUploadsDir, 'product-photos'),
            manufacturingDir: path.join(progiUploadsDir, 'manufacturing'),
        };
    }

    async function isValidDepartment(department) {
        return Boolean(await getDepartment(department));
    }

    async function saveUploadedFiles(files, targetDir) {
        if (!files || files.length === 0) return [];
        if (!targetDir) throw new Error('File uploads are available only for supported product departments');

        const savedFiles = [];
        for (const file of files) {
            const targetName = getOriginalUploadFilename(file);
            const uniqueName = await getUniqueFilename(targetDir, targetName);
            const destinationPath = path.join(targetDir, uniqueName);
            if (!file.path) throw new Error('Uploaded product file has no staging path');
            await fs.promises.rename(file.path, destinationPath);

            const relativePath = toPublicProductUploadPath(targetDir, uniqueName);
            savedFiles.push({
                absolutePath: destinationPath,
                publicPath: relativePath,
            });
        }

        return savedFiles;
    }

    function toPublicProductUploadPath(targetDir, filename) {
        const normalizedTarget = path.resolve(targetDir);
        const productPhotoDir = path.resolve(progiUploadsDir, 'product-photos');
        const dxfDir = path.resolve(progiUploadsDir, 'dxf');
        const manufacturingDir = path.resolve(progiUploadsDir, 'manufacturing');

        if (normalizedTarget === productPhotoDir) return `/dzialy/progi/bolmazdj/${filename}`;
        if (normalizedTarget === dxfDir) return `/dzialy/progi/plikidxf/${filename}`;
        if (normalizedTarget === manufacturingDir) return `/dzialy/progi/productinfophoto/${filename}`;
        return `/uploads/products/progi/${filename}`;
    }

    async function findProduct(department, skuCode) {
        const normalizedId = String(skuCode || '').trim();
        const departmentRow = await getDepartment(department);
        if (!departmentRow) throw new Error(`Department ${department} not found`);

        const product = await db.prisma.product.findUnique({
            where: { skuCode: normalizedId },
            include: { assignedTo: { select: { username: true } } },
        });

        return { product, departmentRow, normalizedId };
    }

    async function buildProductData(data, files, existingProduct = null) {
        const normalizedId = String(data.id || '').trim();
        const productName = String(data.name || '').trim();
        const departmentPaths = getDepartmentProductPaths(data.department);
        const savedFilePaths = [];
        const sourceDetails = {
            ...((existingProduct && existingProduct.sourceDetails) || {}),
        };

        if (!normalizedId) throw new Error('Product SKU is required');
        if (!productName) throw new Error('Product name is required');

        const saveForDepartment = async (fileList, targetDir) => {
            const savedFiles = await saveUploadedFiles(fileList, targetDir);
            savedFilePaths.push(...savedFiles.map((file) => file.absolutePath));
            return savedFiles;
        };

        const savedDxfFiles = await saveForDepartment(files?.dxf, departmentPaths?.dxfDir);
        const savedProductPhotos = await saveForDepartment(
            files?.productPhoto || files?.images,
            departmentPaths?.productPhotoDir,
        );
        const savedManufacturingImages = await saveForDepartment(
            files?.manufacturingImages,
            departmentPaths?.manufacturingDir,
        );

        if (savedDxfFiles.length > 0) {
            sourceDetails.dxfFiles = [
                ...new Set([
                    ...((Array.isArray(sourceDetails.dxfFiles) && sourceDetails.dxfFiles) || []),
                    ...savedDxfFiles.map((file) => file.publicPath),
                ]),
            ];
        }

        if (savedProductPhotos.length > 0) {
            sourceDetails.productPhotos = savedProductPhotos.map((file) => file.publicPath);
        }

        const existingManufacturing =
            existingProduct && existingProduct.manufacturing && typeof existingProduct.manufacturing === 'object'
                ? existingProduct.manufacturing
                : {};
        const manufacturingImages = [
            ...((Array.isArray(existingManufacturing.images) && existingManufacturing.images) || []),
            ...savedManufacturingImages.map((file) => file.publicPath),
        ];
        const manufacturingText =
            data.manufacturingText !== undefined
                ? String(data.manufacturingText || '')
                : existingManufacturing.text || '';
        const manufacturing =
            manufacturingText || manufacturingImages.length > 0
                ? {
                      ...existingManufacturing,
                      text: manufacturingText,
                      matrices: existingManufacturing.matrices || '',
                      images: manufacturingImages,
                  }
                : undefined;

        return {
            productData: {
                skuCode: normalizedId,
                model: productName,
                dimension: data.dimension || '',
                weightKg: Number.parseFloat(data.weight) || 0,
                imagePath: savedProductPhotos[0]?.publicPath || existingProduct?.imagePath || null,
                ...(await getProductAssigneeData(db.prisma, data.assignedTo)),
                isSs: data.ss === 'on' || data.ss === 'true' || data.ss === true,
                manufacturing,
                sourceDetails,
            },
            savedFilePaths,
        };
    }

    function queueProductWrite(files, persistProduct, errorLog, callback) {
        const queuedWrite = productWriteQueue.then(persistProduct);
        productWriteQueue = queuedWrite.catch(() => undefined);
        queuedWrite
            .then((result) => callback(null, result))
            .catch((error) => {
                if (!error.status || error.status >= 500) {
                    console.error(errorLog, error);
                }
                discardUploadedFiles(files).finally(() => {
                    callback(error.status ? error : serviceError('Internal server error: ' + error.message, error));
                });
            });
    }

    function addProduct(data, files, callback) {
        queueProductWrite(files, async () => {
            const { departmentRow, normalizedId } = await findProduct(data.department, data.id);
            const duplicate = await db.prisma.product.findUnique({
                where: { skuCode: normalizedId },
                select: { id: true },
            });
            if (duplicate) throw productSkuConflictError(normalizedId);

            const { productData, savedFilePaths } = await buildProductData(data, files);
            try {
                const product = await db.prisma.product.create({
                    data: {
                        ...productData,
                        departmentId: departmentRow.id,
                    },
                    include: { assignedTo: { select: { username: true } } },
                });

                return { success: true, message: 'Produkt dodany pomyślnie', entry: toLegacyProduct(product) };
            } catch (error) {
                await discardSavedFiles(savedFilePaths);
                if (error.code === 'P2002') throw productSkuConflictError(normalizedId);
                throw error;
            }
        }, 'Error adding product:', callback);
    }

    function updateProduct(data, files, callback) {
        queueProductWrite(files, async () => {
            const { product, departmentRow, normalizedId } = await findProduct(data.department, data.id);
            if (!product) throw new Error(`Product with SKU ${normalizedId} does not exist`);

            const { productData, savedFilePaths } = await buildProductData(data, files, product);
            try {
                const updatedProduct = await db.prisma.product.update({
                    where: { id: product.id },
                    data: {
                        ...productData,
                        departmentId: departmentRow.id,
                        skuCode: normalizedId,
                    },
                    include: { assignedTo: { select: { username: true } } },
                });

                return {
                    success: true,
                    message: 'Produkt zaktualizowany pomyślnie',
                    entry: toLegacyProduct(updatedProduct),
                };
            } catch (error) {
                await discardSavedFiles(savedFilePaths);
                throw error;
            }
        }, 'Error updating product:', callback);
    }

    function deleteProduct(data, callback) {
        findProduct(data.department, data.id)
            .then(async ({ product, normalizedId }) => {
                if (!product) throw new Error(`Product with SKU ${normalizedId} does not exist`);
                await db.prisma.product.delete({ where: { id: product.id } });
                callback(null, { success: true, message: 'Produkt usunięty pomyślnie' });
            })
            .catch((error) => {
                console.error('Error deleting product:', error);
                const message = error.code === 'P2003'
                    ? 'Nie można usunąć produktu, bo jest używany w zamówieniach lub brakach'
                    : error.message || 'Internal server error';
                callback(serviceError(message, error));
            });
    }

    return {
        addProduct,
        deleteProduct,
        discardUploadedFiles,
        ensureNewProductDirs,
        getProductDepartments,
        getProducts,
        isValidDepartment,
        updateProduct,
    };
}

module.exports = createProductsService;
