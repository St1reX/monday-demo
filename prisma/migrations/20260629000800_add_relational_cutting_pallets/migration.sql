CREATE TABLE "cutting_pallets_rel" (
    "id" SERIAL NOT NULL,
    "legacy_id" TEXT,
    "legacy_tab" TEXT NOT NULL,
    "order_id" INTEGER,
    "department_id" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "person" TEXT,
    "sort_order" INTEGER,
    "metadata" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cutting_pallets_rel_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "cutting_pallet_items" (
    "id" SERIAL NOT NULL,
    "cutting_pallet_id" INTEGER NOT NULL,
    "order_item_id" INTEGER,
    "product_id" INTEGER,
    "legacy_item_id" TEXT,
    "source_index" INTEGER,
    "model" TEXT,
    "sku_code" TEXT,
    "quantity" INTEGER,
    "person" TEXT,
    "previous_status" TEXT,
    "payload" JSONB,
    "sort_order" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cutting_pallet_items_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "cutting_pallets_rel_legacy_tab_name_key" ON "cutting_pallets_rel"("legacy_tab", "name");
CREATE INDEX "cutting_pallets_rel_order_id_idx" ON "cutting_pallets_rel"("order_id");
CREATE INDEX "cutting_pallets_rel_department_id_idx" ON "cutting_pallets_rel"("department_id");
CREATE INDEX "cutting_pallet_items_cutting_pallet_id_idx" ON "cutting_pallet_items"("cutting_pallet_id");
CREATE INDEX "cutting_pallet_items_order_item_id_idx" ON "cutting_pallet_items"("order_item_id");
CREATE INDEX "cutting_pallet_items_product_id_idx" ON "cutting_pallet_items"("product_id");

ALTER TABLE "cutting_pallets_rel" ADD CONSTRAINT "cutting_pallets_rel_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders_rel"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "cutting_pallets_rel" ADD CONSTRAINT "cutting_pallets_rel_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "cutting_pallet_items" ADD CONSTRAINT "cutting_pallet_items_cutting_pallet_id_fkey" FOREIGN KEY ("cutting_pallet_id") REFERENCES "cutting_pallets_rel"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "cutting_pallet_items" ADD CONSTRAINT "cutting_pallet_items_order_item_id_fkey" FOREIGN KEY ("order_item_id") REFERENCES "order_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "cutting_pallet_items" ADD CONSTRAINT "cutting_pallet_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE SET NULL ON UPDATE CASCADE;
