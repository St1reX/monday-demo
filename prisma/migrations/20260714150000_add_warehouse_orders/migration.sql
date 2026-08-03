CREATE TYPE "warehouse_order_status" AS ENUM (
    'w_zbieraniu',
    'rozdzielone',
    'gotowe_do_wysylki',
    'zaarchiwizowane'
);

CREATE TYPE "warehouse_order_item_status" AS ENUM (
    'niezebrane',
    'zebrane'
);

CREATE TABLE "warehouse_orders" (
    "id" SERIAL NOT NULL,
    "order_number" TEXT NOT NULL,
    "company" TEXT,
    "status" "warehouse_order_status" NOT NULL DEFAULT 'w_zbieraniu',
    "distributed_at" TIMESTAMP(3),
    "ready_at" TIMESTAMP(3),
    "archived_at" TIMESTAMP(3),
    "created_by" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "warehouse_orders_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "warehouse_order_items" (
    "id" SERIAL NOT NULL,
    "warehouse_order_id" INTEGER NOT NULL,
    "product_id" INTEGER NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 0,
    "status" "warehouse_order_item_status" NOT NULL DEFAULT 'niezebrane',
    "sort_order" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "warehouse_order_items_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "orders_rel"
    ADD COLUMN "source_warehouse_order_id" INTEGER;

ALTER TABLE "order_items"
    ADD COLUMN "source_warehouse_order_item_id" INTEGER;

CREATE UNIQUE INDEX "warehouse_orders_order_number_key"
    ON "warehouse_orders"("order_number");

CREATE INDEX "warehouse_orders_status_created_at_idx"
    ON "warehouse_orders"("status", "created_at");

CREATE INDEX "warehouse_orders_distributed_at_idx"
    ON "warehouse_orders"("distributed_at");

CREATE INDEX "warehouse_order_items_warehouse_order_id_idx"
    ON "warehouse_order_items"("warehouse_order_id");

CREATE INDEX "warehouse_order_items_product_id_idx"
    ON "warehouse_order_items"("product_id");

CREATE INDEX "warehouse_order_items_status_idx"
    ON "warehouse_order_items"("status");

CREATE INDEX "orders_rel_source_warehouse_order_id_idx"
    ON "orders_rel"("source_warehouse_order_id");

CREATE UNIQUE INDEX "order_items_source_warehouse_order_item_id_key"
    ON "order_items"("source_warehouse_order_item_id");

ALTER TABLE "warehouse_order_items"
    ADD CONSTRAINT "warehouse_order_items_warehouse_order_id_fkey"
    FOREIGN KEY ("warehouse_order_id") REFERENCES "warehouse_orders"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "warehouse_order_items"
    ADD CONSTRAINT "warehouse_order_items_product_id_fkey"
    FOREIGN KEY ("product_id") REFERENCES "products"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "orders_rel"
    ADD CONSTRAINT "orders_rel_source_warehouse_order_id_fkey"
    FOREIGN KEY ("source_warehouse_order_id") REFERENCES "warehouse_orders"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "order_items"
    ADD CONSTRAINT "order_items_source_warehouse_order_item_id_fkey"
    FOREIGN KEY ("source_warehouse_order_item_id") REFERENCES "warehouse_order_items"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;
