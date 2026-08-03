ALTER TABLE "products" DROP CONSTRAINT IF EXISTS "products_department_id_sku_code_key";

ALTER TABLE "products" ADD CONSTRAINT "products_sku_code_key" UNIQUE ("sku_code");
