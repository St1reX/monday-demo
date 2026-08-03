INSERT INTO "lasers" ("name", "sort_order")
VALUES
    ('Laser Groszek', 10),
    ('Laser Kamionka', 20),
    ('Laser Groszek Tomek', 30)
ON CONFLICT ("name") DO UPDATE SET
    "sort_order" = EXCLUDED."sort_order",
    "active" = true,
    "updated_at" = CURRENT_TIMESTAMP;

WITH source_laser AS (
    SELECT "id" FROM "lasers" WHERE "name" = 'Laser Laskowa'
),
target_laser AS (
    SELECT "id" FROM "lasers" WHERE "name" = 'Laser Groszek Tomek'
)
UPDATE "order_items"
SET "laser_id" = (SELECT "id" FROM target_laser)
WHERE "laser_id" = (SELECT "id" FROM source_laser)
  AND EXISTS (SELECT 1 FROM source_laser)
  AND EXISTS (SELECT 1 FROM target_laser);

WITH source_laser AS (
    SELECT "id" FROM "lasers" WHERE "name" = 'Laser Laskowa'
),
target_laser AS (
    SELECT "id" FROM "lasers" WHERE "name" = 'Laser Groszek Tomek'
)
UPDATE "braki_shortages"
SET "laser_id" = (SELECT "id" FROM target_laser)
WHERE "laser_id" = (SELECT "id" FROM source_laser)
  AND EXISTS (SELECT 1 FROM source_laser)
  AND EXISTS (SELECT 1 FROM target_laser);

DELETE FROM "lasers"
WHERE "name" = 'Laser Laskowa'
  AND EXISTS (SELECT 1 FROM "lasers" WHERE "name" = 'Laser Groszek Tomek');

UPDATE "lasers"
SET "name" = 'Laser Groszek Tomek',
    "sort_order" = 30,
    "updated_at" = CURRENT_TIMESTAMP
WHERE "name" = 'Laser Laskowa';

CREATE TABLE "sheet_rolls" (
    "id" SERIAL NOT NULL,
    "tab_key" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "received_date" TEXT,
    "weight" DOUBLE PRECISION,
    "width" DOUBLE PRECISION,
    "thickness" DOUBLE PRECISION,
    "grade" TEXT,
    "hardness" DOUBLE PRECISION,
    "status" TEXT,
    "install_date" TEXT,
    "machine" TEXT,
    "installed_at" TIMESTAMP(3),
    "partial_install" BOOLEAN NOT NULL DEFAULT false,
    "original_weight_before_partial" DOUBLE PRECISION,
    "laser_id" INTEGER,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "payload" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sheet_rolls_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "sheet_rolls_tab_key_sort_order_idx" ON "sheet_rolls"("tab_key", "sort_order");
CREATE INDEX "sheet_rolls_laser_id_idx" ON "sheet_rolls"("laser_id");
CREATE INDEX "sheet_rolls_number_idx" ON "sheet_rolls"("number");

ALTER TABLE "sheet_rolls"
    ADD CONSTRAINT "sheet_rolls_laser_id_fkey"
    FOREIGN KEY ("laser_id") REFERENCES "lasers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

WITH source AS (
    SELECT "data"::jsonb AS data
    FROM "rolls"
    WHERE "data" IS NOT NULL AND TRIM("data") <> ''
    ORDER BY "id"
    LIMIT 1
),
entries AS (
    SELECT entry.key AS old_tab_key, entry.value AS rolls
    FROM source
    CROSS JOIN LATERAL jsonb_each(source.data) AS entry(key, value)
    WHERE jsonb_typeof(entry.value) = 'array'
),
items AS (
    SELECT
        entries.old_tab_key,
        item.value AS roll,
        item.ordinality::integer - 1 AS sort_order,
        NULLIF(item.value->>'date', 'Brak') AS received_date,
        CASE
            WHEN replace(item.value->>'weight', ',', '.') ~ '^-?[0-9]+(\.[0-9]+)?$'
                THEN replace(item.value->>'weight', ',', '.')::double precision
            ELSE NULL
        END AS weight,
        CASE
            WHEN replace(item.value->>'width', ',', '.') ~ '^-?[0-9]+(\.[0-9]+)?$'
                THEN replace(item.value->>'width', ',', '.')::double precision
            ELSE NULL
        END AS width,
        CASE
            WHEN replace(item.value->>'thickness', ',', '.') ~ '^-?[0-9]+(\.[0-9]+)?$'
                THEN replace(item.value->>'thickness', ',', '.')::double precision
            ELSE NULL
        END AS thickness,
        CASE
            WHEN replace(item.value->>'hardness', ',', '.') ~ '^-?[0-9]+(\.[0-9]+)?$'
                THEN replace(item.value->>'hardness', ',', '.')::double precision
            ELSE NULL
        END AS hardness,
        CASE
            WHEN replace(item.value->>'originalWeightBeforePartial', ',', '.') ~ '^-?[0-9]+(\.[0-9]+)?$'
                THEN replace(item.value->>'originalWeightBeforePartial', ',', '.')::double precision
            ELSE NULL
        END AS original_weight_before_partial
    FROM entries
    CROSS JOIN LATERAL jsonb_array_elements(entries.rolls) WITH ORDINALITY AS item(value, ordinality)
    WHERE COALESCE(NULLIF(item.value->>'number', ''), NULL) IS NOT NULL
),
mapped AS (
    SELECT
        CASE
            WHEN old_tab_key = 'laser-andrzej' THEN 'laser-kamionka'
            WHEN old_tab_key = 'groszek-laskowa' THEN 'laser-groszek'
            WHEN old_tab_key = 'laser-tomek' THEN 'laser-groszek-tomek'
            WHEN old_tab_key = 'blacha-08' AND width BETWEEN 1100 AND 1400 AND COALESCE(hardness, 999) <= 5 THEN 'laser-kamionka'
            WHEN old_tab_key = 'blacha-08' AND width BETWEEN 1400 AND 1560 AND COALESCE(hardness, 999) <= 5 THEN 'laser-groszek-tomek'
            WHEN old_tab_key = 'blacha-08' THEN 'laser-groszek'
            ELSE old_tab_key
        END AS tab_key,
        CASE
            WHEN old_tab_key = 'laser-andrzej' THEN 'Laser Kamionka'
            WHEN old_tab_key = 'groszek-laskowa' THEN 'Laser Groszek'
            WHEN old_tab_key = 'laser-tomek' THEN 'Laser Groszek Tomek'
            WHEN old_tab_key = 'blacha-08' AND width BETWEEN 1100 AND 1400 AND COALESCE(hardness, 999) <= 5 THEN 'Laser Kamionka'
            WHEN old_tab_key = 'blacha-08' AND width BETWEEN 1400 AND 1560 AND COALESCE(hardness, 999) <= 5 THEN 'Laser Groszek Tomek'
            WHEN old_tab_key = 'blacha-08' THEN 'Laser Groszek'
            ELSE NULL
        END AS laser_name,
        roll,
        sort_order,
        received_date,
        weight,
        width,
        thickness,
        hardness,
        original_weight_before_partial
    FROM items
)
INSERT INTO "sheet_rolls" (
    "tab_key",
    "number",
    "received_date",
    "weight",
    "width",
    "thickness",
    "grade",
    "hardness",
    "status",
    "install_date",
    "machine",
    "installed_at",
    "partial_install",
    "original_weight_before_partial",
    "laser_id",
    "sort_order",
    "payload"
)
SELECT
    mapped.tab_key,
    mapped.roll->>'number',
    mapped.received_date,
    mapped.weight,
    mapped.width,
    mapped.thickness,
    NULLIF(mapped.roll->>'grade', 'Brak'),
    mapped.hardness,
    NULLIF(mapped.roll->>'status', 'Brak'),
    NULLIF(mapped.roll->>'installDate', 'Brak'),
    NULLIF(mapped.roll->>'machine', 'Brak'),
    CASE
        WHEN mapped.roll->>'installedTimestamp' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T'
            THEN (mapped.roll->>'installedTimestamp')::timestamp
        ELSE NULL
    END,
    CASE
        WHEN LOWER(COALESCE(mapped.roll->>'partialInstall', 'false')) IN ('true', '1', 'yes', 'tak')
            THEN true
        ELSE false
    END,
    mapped.original_weight_before_partial,
    lasers."id",
    mapped.sort_order,
    mapped.roll
FROM mapped
LEFT JOIN "lasers" ON "lasers"."name" = mapped.laser_name
ON CONFLICT DO NOTHING;
