ALTER TABLE "order_pallets"
    ADD COLUMN IF NOT EXISTS "warehouse_order_id" INTEGER,
    ADD COLUMN IF NOT EXISTS "owner_department_id" INTEGER;

ALTER TABLE "order_pallets"
    ALTER COLUMN "order_id" DROP NOT NULL;

UPDATE "order_pallets" AS pallet
SET
    "warehouse_order_id" = COALESCE(pallet."warehouse_order_id", department_order."source_warehouse_order_id"),
    "owner_department_id" = COALESCE(pallet."owner_department_id", department_order."department_id")
FROM "orders_rel" AS department_order
WHERE pallet."order_id" = department_order."id";

CREATE TABLE IF NOT EXISTS "pallet_order_assignments" (
    "pallet_id" INTEGER NOT NULL,
    "order_id" INTEGER NOT NULL,
    "assigned_by_id" INTEGER,
    "assigned_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "pallet_order_assignments_pkey" PRIMARY KEY ("pallet_id", "order_id")
);

INSERT INTO "pallet_order_assignments" ("pallet_id", "order_id")
SELECT "id", "order_id"
FROM "order_pallets"
WHERE "order_id" IS NOT NULL
ON CONFLICT ("pallet_id", "order_id") DO NOTHING;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'order_pallets_warehouse_order_id_fkey'
    ) THEN
        ALTER TABLE "order_pallets"
            ADD CONSTRAINT "order_pallets_warehouse_order_id_fkey"
            FOREIGN KEY ("warehouse_order_id") REFERENCES "warehouse_orders"("id")
            ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'order_pallets_owner_department_id_fkey'
    ) THEN
        ALTER TABLE "order_pallets"
            ADD CONSTRAINT "order_pallets_owner_department_id_fkey"
            FOREIGN KEY ("owner_department_id") REFERENCES "departments"("id")
            ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'pallet_order_assignments_pallet_id_fkey'
    ) THEN
        ALTER TABLE "pallet_order_assignments"
            ADD CONSTRAINT "pallet_order_assignments_pallet_id_fkey"
            FOREIGN KEY ("pallet_id") REFERENCES "order_pallets"("id")
            ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'pallet_order_assignments_order_id_fkey'
    ) THEN
        ALTER TABLE "pallet_order_assignments"
            ADD CONSTRAINT "pallet_order_assignments_order_id_fkey"
            FOREIGN KEY ("order_id") REFERENCES "orders_rel"("id")
            ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'pallet_order_assignments_assigned_by_id_fkey'
    ) THEN
        ALTER TABLE "pallet_order_assignments"
            ADD CONSTRAINT "pallet_order_assignments_assigned_by_id_fkey"
            FOREIGN KEY ("assigned_by_id") REFERENCES "app_users"("id")
            ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS "order_pallets_warehouse_order_id_idx"
    ON "order_pallets"("warehouse_order_id");

CREATE INDEX IF NOT EXISTS "order_pallets_owner_department_id_idx"
    ON "order_pallets"("owner_department_id");

CREATE INDEX IF NOT EXISTS "order_pallets_warehouse_order_id_owner_department_id_name_idx"
    ON "order_pallets"("warehouse_order_id", "owner_department_id", "name");

CREATE INDEX IF NOT EXISTS "pallet_order_assignments_order_id_idx"
    ON "pallet_order_assignments"("order_id");

CREATE INDEX IF NOT EXISTS "pallet_order_assignments_assigned_by_id_idx"
    ON "pallet_order_assignments"("assigned_by_id");
