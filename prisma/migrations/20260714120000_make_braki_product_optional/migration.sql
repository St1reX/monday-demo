ALTER TABLE "braki_shortages"
    ADD COLUMN IF NOT EXISTS "product_name" TEXT,
    ADD COLUMN IF NOT EXISTS "sku_code" TEXT,
    ADD COLUMN IF NOT EXISTS "dimension" TEXT;

UPDATE "braki_shortages" AS "shortage"
SET
    "product_name" = COALESCE("shortage"."product_name", "product"."model"),
    "sku_code" = COALESCE("shortage"."sku_code", "product"."sku_code"),
    "dimension" = COALESCE("shortage"."dimension", "product"."dimension")
FROM "products" AS "product"
WHERE "shortage"."product_id" = "product"."id";

ALTER TABLE "braki_shortages"
    DROP CONSTRAINT IF EXISTS "braki_shortages_product_id_fkey";

ALTER TABLE "braki_shortages"
    ALTER COLUMN "product_id" DROP NOT NULL;

ALTER TABLE "braki_shortages"
    ADD CONSTRAINT "braki_shortages_product_id_fkey"
    FOREIGN KEY ("product_id") REFERENCES "products"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;
