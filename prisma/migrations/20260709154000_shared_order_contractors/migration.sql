WITH ranked_contractors AS (
    SELECT
        id,
        FIRST_VALUE(id) OVER (
            PARTITION BY lower(trim(name))
            ORDER BY active DESC, sort_order ASC, id ASC
        ) AS keeper_id,
        ROW_NUMBER() OVER (
            PARTITION BY lower(trim(name))
            ORDER BY active DESC, sort_order ASC, id ASC
        ) AS row_number
    FROM "order_contractors"
)
UPDATE "orders_rel" AS order_row
SET "contractor_id" = ranked_contractors.keeper_id
FROM ranked_contractors
WHERE order_row."contractor_id" = ranked_contractors.id
  AND ranked_contractors.row_number > 1;

WITH ranked_contractors AS (
    SELECT
        id,
        ROW_NUMBER() OVER (
            PARTITION BY lower(trim(name))
            ORDER BY active DESC, sort_order ASC, id ASC
        ) AS row_number
    FROM "order_contractors"
)
DELETE FROM "order_contractors"
USING ranked_contractors
WHERE "order_contractors".id = ranked_contractors.id
  AND ranked_contractors.row_number > 1;

DROP INDEX IF EXISTS "order_contractors_department_id_name_key";
DROP INDEX IF EXISTS "idx_order_contractors_department_active_sort";

ALTER TABLE "order_contractors"
    DROP CONSTRAINT IF EXISTS "order_contractors_department_id_fkey";

ALTER TABLE "order_contractors"
    DROP COLUMN IF EXISTS "department_id";

CREATE UNIQUE INDEX "order_contractors_name_key"
    ON "order_contractors"("name");

CREATE INDEX "idx_order_contractors_active_sort"
    ON "order_contractors"("active", "sort_order");
