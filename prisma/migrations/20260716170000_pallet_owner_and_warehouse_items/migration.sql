ALTER TABLE "order_pallets"
    ADD COLUMN IF NOT EXISTS "owner_user_id" INTEGER;

ALTER TABLE "warehouse_order_items"
    ADD COLUMN IF NOT EXISTS "pallet_id" INTEGER;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'order_pallets_owner_user_id_fkey'
    ) THEN
        ALTER TABLE "order_pallets"
            ADD CONSTRAINT "order_pallets_owner_user_id_fkey"
            FOREIGN KEY ("owner_user_id") REFERENCES "app_users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'warehouse_order_items_pallet_id_fkey'
    ) THEN
        ALTER TABLE "warehouse_order_items"
            ADD CONSTRAINT "warehouse_order_items_pallet_id_fkey"
            FOREIGN KEY ("pallet_id") REFERENCES "order_pallets"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS "order_pallets_owner_user_id_idx"
    ON "order_pallets"("owner_user_id");

CREATE INDEX IF NOT EXISTS "warehouse_order_items_pallet_id_idx"
    ON "warehouse_order_items"("pallet_id");
