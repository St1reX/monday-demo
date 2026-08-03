ALTER TABLE "warehouse_orders" ADD COLUMN "no_pallets" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "order_pallets" ADD COLUMN "manual_weight_kg" DOUBLE PRECISION;
