ALTER TABLE "warehouse_orders"
    ADD COLUMN "order_type" TEXT NOT NULL DEFAULT 'BULK';

CREATE TABLE "warehouse_order_packages" (
    "id" SERIAL NOT NULL,
    "warehouse_order_id" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "weight_kg" DOUBLE PRECISION,
    "gls_parcel_id" TEXT,
    "gls_parcel_number" TEXT,
    "gls_label_path" TEXT,
    "gls_label_created_at" TIMESTAMP(3),
    "gls_metadata" JSONB,
    "print_job_id" INTEGER,
    "printed_at" TIMESTAMP(3),
    "sort_order" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "warehouse_order_packages_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "warehouse_order_items"
    ADD COLUMN "package_id" INTEGER;

ALTER TABLE "braki_shortages"
    ADD COLUMN "source_warehouse_order_id" INTEGER,
    ADD COLUMN "source_warehouse_order_item_id" INTEGER;

CREATE UNIQUE INDEX "warehouse_order_packages_warehouse_order_id_name_key"
    ON "warehouse_order_packages"("warehouse_order_id", "name");

CREATE INDEX "warehouse_orders_order_type_status_id_idx"
    ON "warehouse_orders"("order_type", "status_id");

CREATE INDEX "warehouse_order_packages_warehouse_order_id_idx"
    ON "warehouse_order_packages"("warehouse_order_id");

CREATE INDEX "warehouse_order_packages_print_job_id_idx"
    ON "warehouse_order_packages"("print_job_id");

CREATE INDEX "warehouse_order_items_package_id_idx"
    ON "warehouse_order_items"("package_id");

CREATE UNIQUE INDEX "braki_shortages_source_warehouse_order_item_id_key"
    ON "braki_shortages"("source_warehouse_order_item_id");

CREATE INDEX "braki_shortages_source_warehouse_order_id_idx"
    ON "braki_shortages"("source_warehouse_order_id");

ALTER TABLE "warehouse_order_packages"
    ADD CONSTRAINT "warehouse_order_packages_warehouse_order_id_fkey"
    FOREIGN KEY ("warehouse_order_id") REFERENCES "warehouse_orders"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "warehouse_order_items"
    ADD CONSTRAINT "warehouse_order_items_package_id_fkey"
    FOREIGN KEY ("package_id") REFERENCES "warehouse_order_packages"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "braki_shortages"
    ADD CONSTRAINT "braki_shortages_source_warehouse_order_id_fkey"
    FOREIGN KEY ("source_warehouse_order_id") REFERENCES "warehouse_orders"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "braki_shortages"
    ADD CONSTRAINT "braki_shortages_source_warehouse_order_item_id_fkey"
    FOREIGN KEY ("source_warehouse_order_item_id") REFERENCES "warehouse_order_items"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;
