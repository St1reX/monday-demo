TRUNCATE TABLE "braki_shortages" RESTART IDENTITY;

ALTER TABLE "braki_shortages"
    DROP COLUMN IF EXISTS "department",
    DROP COLUMN IF EXISTS "skuCode",
    DROP COLUMN IF EXISTS "model",
    ADD COLUMN "department_id" INTEGER NOT NULL,
    ADD COLUMN "product_id" INTEGER NOT NULL;

CREATE INDEX "braki_shortages_department_id_is_archived_idx"
    ON "braki_shortages"("department_id", "is_archived");

CREATE INDEX "braki_shortages_product_id_idx"
    ON "braki_shortages"("product_id");

ALTER TABLE "braki_shortages"
    ADD CONSTRAINT "braki_shortages_department_id_fkey"
    FOREIGN KEY ("department_id") REFERENCES "departments"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "braki_shortages"
    ADD CONSTRAINT "braki_shortages_product_id_fkey"
    FOREIGN KEY ("product_id") REFERENCES "products"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
