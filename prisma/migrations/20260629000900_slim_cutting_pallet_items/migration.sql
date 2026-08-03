ALTER TABLE "cutting_pallet_items" DROP CONSTRAINT IF EXISTS "cutting_pallet_items_product_id_fkey";

DROP INDEX IF EXISTS "cutting_pallet_items_product_id_idx";

ALTER TABLE "cutting_pallet_items"
    DROP COLUMN IF EXISTS "product_id",
    DROP COLUMN IF EXISTS "model",
    DROP COLUMN IF EXISTS "sku_code",
    DROP COLUMN IF EXISTS "quantity",
    DROP COLUMN IF EXISTS "person";
