UPDATE "products" AS p
SET "assigned_to" = source."assigned_to"
FROM (
    SELECT DISTINCT ON ("product_id") "product_id", "assigned_to"
    FROM "order_items"
    WHERE "assigned_to" IS NOT NULL AND btrim("assigned_to") <> ''
    ORDER BY "product_id", "id" DESC
) AS source
WHERE p."id" = source."product_id"
  AND (p."assigned_to" IS NULL OR btrim(p."assigned_to") = '');

ALTER TABLE "order_items" DROP COLUMN IF EXISTS "assigned_to";
