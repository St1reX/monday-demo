const fs = require('fs');
const path = require('path');

const VALID_DEPARTMENTS = ['progi', 'blotniki', 'ss', 'opaski'];

function serviceError(status, message, cause) {
    const error = new Error(message);
    error.status = status;
    error.cause = cause;
    return error;
}

function normalizeText(value) {
    if (value === null || value === undefined) return null;
    const normalized = String(value).trim();
    return normalized.length ? normalized : null;
}

function normalizeCountry(value) {
    const country = normalizeText(value)?.toUpperCase() || 'PL';

    if (!/^[A-Z]{2}$/.test(country)) {
        return null;
    }

    return country;
}

function createContractorService({ baseDir, db }) {
    function isValidDepartment(department) {
        return VALID_DEPARTMENTS.includes(department);
    }

    function getContractorsDir() {
        const directory = path.join(baseDir, 'data', 'uploads', 'order-contractors');
        if (!fs.existsSync(directory)) fs.mkdirSync(directory, { recursive: true });
        return directory;
    }

    function getPhotoForCompany(companyName) {
        const directory = getContractorsDir();
        const targetFile = fs.readdirSync(directory).find((file) => {
            const nameWithoutExtension = path.basename(file, path.extname(file));
            return nameWithoutExtension.toLowerCase() === companyName.toLowerCase();
        });
        return targetFile || null;
    }

    function getContractors(department, callback) {
        Promise.resolve()
            .then(async () => {
                const contractors = await db.prisma.orderContractor.findMany({
                    where: {
                        active: true,
                    },
                    orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
                    select: {
                        id: true,
                        name: true,
                        photo: true,
                        street: true,
                        buildingNumber: true,
                        city: true,
                        postalCode: true,
                        country: true,
                    },
                });

                return contractors.map((contractor) => ({
                    id: contractor.id,
                    name: contractor.name,
                    photo: contractor.photo || getPhotoForCompany(contractor.name),
                    street: contractor.street,
                    buildingNumber: contractor.buildingNumber,
                    city: contractor.city,
                    postalCode: contractor.postalCode,
                    country: contractor.country,
                }));
            })
            .then((companies) => callback(null, companies))
            .catch((error) => {
                console.error(`Error reading contractors for ${department}:`, error);
                callback(serviceError(500, 'Nie udało się pobrać listy firm', error));
            });
    }

    function addContractor(file, rawData, callback) {
        Promise.resolve()
            .then(async () => {
                const companyName = normalizeText(rawData?.name);
                const street = normalizeText(rawData?.street);
                const buildingNumber = normalizeText(rawData?.buildingNumber);
                const city = normalizeText(rawData?.city);
                const postalCode = normalizeText(rawData?.postalCode);
                const country = normalizeCountry(rawData?.country);

                if (!file) {
                    return callback(serviceError(400, 'Brak pliku graficznego'));
                }

                if (!companyName) {
                    if (fs.existsSync(file.path)) fs.unlinkSync(file.path);
                    return callback(serviceError(400, 'Nazwa firmy jest wymagana'));
                }

                if (!street) {
                    if (fs.existsSync(file.path)) fs.unlinkSync(file.path);
                    return callback(serviceError(400, 'Ulica jest wymagana'));
                }

                if (!buildingNumber) {
                    if (fs.existsSync(file.path)) fs.unlinkSync(file.path);
                    return callback(serviceError(400, 'Numer budynku jest wymagany'));
                }

                if (!city) {
                    if (fs.existsSync(file.path)) fs.unlinkSync(file.path);
                    return callback(serviceError(400, 'Miejscowość jest wymagana'));
                }

                if (!postalCode) {
                    if (fs.existsSync(file.path)) fs.unlinkSync(file.path);
                    return callback(serviceError(400, 'Kod pocztowy jest wymagany'));
                }

                if (!country) {
                    if (fs.existsSync(file.path)) fs.unlinkSync(file.path);
                    return callback(
                        serviceError(400, 'Kod państwa musi być zgodny z ISO 3166-1 alpha-2'),
                    );
                }

                const contractor = await db.prisma.orderContractor.upsert({
                    where: {
                        name: companyName,
                    },
                    create: {
                        name: companyName,
                        photo: file.filename,
                        street,
                        buildingNumber,
                        city,
                        postalCode,
                        country,
                        sortOrder: 1000,
                    },
                    update: {
                        photo: file.filename,
                        street,
                        buildingNumber,
                        city,
                        postalCode,
                        country,
                        active: true,
                    },
                    select: {
                        id: true,
                        name: true,
                        photo: true,
                        street: true,
                        buildingNumber: true,
                        city: true,
                        postalCode: true,
                        country: true,
                    },
                });

                callback(null, {
                    success: true,
                    contractor,
                });
            })
            .catch((error) => {
                if (file?.path && fs.existsSync(file.path)) {
                    fs.unlinkSync(file.path);
                }

                console.error('Error adding contractor:', error);
                callback(serviceError(500, 'Błąd podczas dodawania firmy', error));
            });
    }

    function deleteContractor(department, contractorName, callback) {
        Promise.resolve()
            .then(async () => {
                const directory = getContractorsDir();
                const targetFile = fs.readdirSync(directory).find((file) => {
                    const nameWithoutExtension = path.basename(file, path.extname(file));
                    return nameWithoutExtension.toLowerCase() === contractorName.toLowerCase();
                });
                const result = await db.prisma.orderContractor.updateMany({
                    where: {
                        name: contractorName,
                    },
                    data: { active: false },
                });

                if (!targetFile && result.count === 0) {
                    return callback(serviceError(404, 'Nie znaleziono firmy'));
                }
                if (targetFile) fs.unlinkSync(path.join(directory, targetFile));
                callback(null, { success: true, message: 'Firma została usunięta' });
            })
            .catch((error) => {
                console.error('Error deleting contractor:', error);
                callback(serviceError(500, 'Błąd podczas usuwania firmy', error));
            });
    }

    return {
        addContractor,
        deleteContractor,
        getContractors,
        getContractorsDir,
        isValidDepartment,
    };
}

module.exports = createContractorService;
