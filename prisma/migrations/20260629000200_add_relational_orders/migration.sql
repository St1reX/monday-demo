CREATE TABLE "orders_rel" (
    "id" SERIAL NOT NULL,
    "legacy_tab" TEXT,
    "legacy_id" TEXT,
    "department_id" INTEGER NOT NULL,
    "type" TEXT NOT NULL DEFAULT 'standard',
    "name" TEXT,
    "company" TEXT,
    "status" TEXT,
    "is_archived" BOOLEAN NOT NULL DEFAULT false,
    "date_from" TIMESTAMP(3),
    "date_to" TIMESTAMP(3),
    "created_by" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "orders_rel_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "braki_shortages" ADD COLUMN "is_archived" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "order_pallets" (
    "id" SERIAL NOT NULL,
    "order_id" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "status" TEXT,
    "sort_order" INTEGER,

    CONSTRAINT "order_pallets_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "order_items" (
    "id" SERIAL NOT NULL,
    "order_id" INTEGER NOT NULL,
    "product_id" INTEGER NOT NULL,
    "pallet_id" INTEGER,
    "quantity" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT,
    "assigned_to" TEXT,
    "laser" TEXT,
    "sort_order" INTEGER,

    CONSTRAINT "order_items_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "orders_rel_legacy_tab_legacy_id_type_key" ON "orders_rel"("legacy_tab", "legacy_id", "type");
CREATE INDEX "orders_rel_department_id_type_idx" ON "orders_rel"("department_id", "type");
CREATE UNIQUE INDEX "order_pallets_order_id_name_key" ON "order_pallets"("order_id", "name");
CREATE INDEX "order_pallets_order_id_idx" ON "order_pallets"("order_id");
CREATE INDEX "order_items_order_id_idx" ON "order_items"("order_id");
CREATE INDEX "order_items_product_id_idx" ON "order_items"("product_id");
CREATE INDEX "order_items_pallet_id_idx" ON "order_items"("pallet_id");

ALTER TABLE "orders_rel" ADD CONSTRAINT "orders_rel_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "order_pallets" ADD CONSTRAINT "order_pallets_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders_rel"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders_rel"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_pallet_id_fkey" FOREIGN KEY ("pallet_id") REFERENCES "order_pallets"("id") ON DELETE SET NULL ON UPDATE CASCADE;
