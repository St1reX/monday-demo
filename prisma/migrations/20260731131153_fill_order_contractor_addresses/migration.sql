-- Inter Cars Czosnów
-- Zmieniamy dotychczasowe "Intercars" na "Intercars Czosnów"
UPDATE "order_contractors"
SET
    "name" = 'Intercars Czosnów',
    "street" = 'Gdańska',
    "building_number" = '15',
    "city" = 'Cząstków Polski',
    "postal_code" = '05-152',
    "country" = 'PL',
    "updated_at" = CURRENT_TIMESTAMP
WHERE "name" = 'Intercars';


-- Inter Cars Rumunia
-- Według przekazanych danych korzysta z adresu IC Czosnów
UPDATE "order_contractors"
SET
    "street" = 'Gdańska',
    "building_number" = '15',
    "city" = 'Cząstków Polski',
    "postal_code" = '05-152',
    "country" = 'PL',
    "updated_at" = CURRENT_TIMESTAMP
WHERE "name" = 'Intercars Rumunia';


-- Inter Cars Sosnowiec
INSERT INTO "order_contractors" (
    "name",
    "photo",
    "street",
    "building_number",
    "city",
    "postal_code",
    "country",
    "active",
    "sort_order",
    "created_at",
    "updated_at"
)
VALUES (
    'Intercars Sosnowiec',
    'Intercars.png',
    'Logistyczna',
    '1',
    'Sosnowiec',
    '41-208',
    'PL',
    TRUE,
    16,
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP
)
ON CONFLICT ("name") DO UPDATE
SET
    "photo" = EXCLUDED."photo",
    "street" = EXCLUDED."street",
    "building_number" = EXCLUDED."building_number",
    "city" = EXCLUDED."city",
    "postal_code" = EXCLUDED."postal_code",
    "country" = EXCLUDED."country",
    "active" = TRUE,
    "updated_at" = CURRENT_TIMESTAMP;


-- Inter Cars Swobodnia
INSERT INTO "order_contractors" (
    "name",
    "photo",
    "street",
    "building_number",
    "city",
    "postal_code",
    "country",
    "active",
    "sort_order",
    "created_at",
    "updated_at"
)
VALUES (
    'Intercars Swobodnia',
    'Intercars.png',
    'Swobodnia',
    '35',
    'Pomiechówek',
    '05-180',
    'PL',
    TRUE,
    17,
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP
)
ON CONFLICT ("name") DO UPDATE
SET
    "photo" = EXCLUDED."photo",
    "street" = EXCLUDED."street",
    "building_number" = EXCLUDED."building_number",
    "city" = EXCLUDED."city",
    "postal_code" = EXCLUDED."postal_code",
    "country" = EXCLUDED."country",
    "active" = TRUE,
    "updated_at" = CURRENT_TIMESTAMP;


-- Remparta
UPDATE "order_contractors"
SET
    "street" = 'VEIVERIU G.',
    "building_number" = '47A',
    "city" = 'Kowno',
    "postal_code" = '46281',
    "country" = 'LT',
    "updated_at" = CURRENT_TIMESTAMP
WHERE "name" = 'Remparta';


-- EasyParts / Aparts Group
UPDATE "order_contractors"
SET
    "street" = 'Główna',
    "building_number" = '34',
    "city" = 'Bielawa',
    "postal_code" = '55-093',
    "country" = 'PL',
    "updated_at" = CURRENT_TIMESTAMP
WHERE "name" = 'EasyParts';


-- 4Cars ma ten sam adres co Shodi
UPDATE "order_contractors"
SET
    "street" = 'Krasne',
    "building_number" = '9',
    "city" = 'Krasne',
    "postal_code" = '36-007',
    "country" = 'PL',
    "updated_at" = CURRENT_TIMESTAMP
WHERE "name" = '4Cars';


-- Klokkerholm
UPDATE "order_contractors"
SET
    "street" = 'KLØVERVEJ',
    "building_number" = '6',
    "city" = 'HJALLERUP',
    "postal_code" = '9320',
    "country" = 'DK',
    "updated_at" = CURRENT_TIMESTAMP
WHERE "name" = 'Klokkerholm';


-- Signeda celowo pozostaje bez danych adresowych
UPDATE "order_contractors"
SET
    "street" = NULL,
    "building_number" = NULL,
    "city" = NULL,
    "postal_code" = NULL,
    "country" = 'PL',
    "updated_at" = CURRENT_TIMESTAMP
WHERE "name" = 'Signeda';