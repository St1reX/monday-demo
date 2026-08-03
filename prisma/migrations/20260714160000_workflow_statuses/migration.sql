CREATE TABLE "workflow_statuses" (
    "id" SERIAL NOT NULL,
    "scope" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "color" TEXT,
    "icon" TEXT,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "is_terminal" BOOLEAN NOT NULL DEFAULT false,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "department_id" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "workflow_statuses_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "workflow_statuses_global_scope_code_key"
    ON "workflow_statuses"("scope", "code")
    WHERE "department_id" IS NULL;

CREATE UNIQUE INDEX "workflow_statuses_department_scope_code_key"
    ON "workflow_statuses"("scope", "department_id", "code")
    WHERE "department_id" IS NOT NULL;

CREATE INDEX "workflow_statuses_scope_active_sort_order_idx"
    ON "workflow_statuses"("scope", "active", "sort_order");

CREATE INDEX "workflow_statuses_department_id_idx"
    ON "workflow_statuses"("department_id");

ALTER TABLE "workflow_statuses"
    ADD CONSTRAINT "workflow_statuses_department_id_fkey"
    FOREIGN KEY ("department_id") REFERENCES "departments"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;

INSERT INTO "workflow_statuses" ("scope", "code", "label", "color", "icon", "sort_order", "is_default", "is_terminal")
VALUES
    ('department_order', 'ACTIVE', 'Na Produkcji', '#2563eb', 'activity', 10, true, false),
    ('department_order', 'SENT_TO_WAREHOUSE', 'Na Magazynie', '#0f766e', 'warehouse', 20, false, false),
    ('department_order', 'ARCHIVED', 'Zarchiwizowane', '#64748b', 'archive', 90, false, true),
    ('department_item', 'CUT', 'Wycięte', '#6b7280', NULL, 10, false, false),
    ('department_item', 'SHEETS', 'Arkusze', '#8b5cf6', NULL, 20, false, false),
    ('department_item', 'IN_PROGRESS', 'W trakcie', '#f59e0b', NULL, 30, false, false),
    ('department_item', 'CUTTING_IN_PROGRESS', 'W trakcie cięcia', '#2563eb', NULL, 40, false, false),
    ('department_item', 'DONE', 'Gotowe', '#10b981', NULL, 50, false, true),
    ('department_item', 'PACKED_WAREHOUSE', 'Spakowane Magazyn', '#0f766e', NULL, 60, false, true),
    ('warehouse_order', 'IN_COLLECTION', 'W zbieraniu', '#2563eb', NULL, 10, true, false),
    ('warehouse_order', 'DISTRIBUTED', 'Rozdzielone', '#7c3aed', NULL, 20, false, false),
    ('warehouse_order', 'READY_TO_SHIP', 'Gotowe do wysyłki', '#10b981', NULL, 30, false, false),
    ('warehouse_order', 'ARCHIVED', 'Zaarchiwizowane', '#64748b', NULL, 90, false, true),
    ('warehouse_item', 'NOT_COLLECTED', 'Niezebrane', '#f59e0b', NULL, 10, true, false),
    ('warehouse_item', 'COLLECTED', 'Zebrane', '#10b981', NULL, 20, false, true)
ON CONFLICT DO NOTHING;

ALTER TABLE "orders_rel" ADD COLUMN "status_id" INTEGER;
ALTER TABLE "order_items" ADD COLUMN "status_id" INTEGER;
ALTER TABLE "warehouse_orders" ADD COLUMN "status_id" INTEGER;
ALTER TABLE "warehouse_order_items" ADD COLUMN "status_id" INTEGER;

UPDATE "orders_rel"
SET "status_id" = (
    SELECT "id"
    FROM "workflow_statuses"
    WHERE "scope" = 'department_order'
      AND "code" = CASE "orders_rel"."status"::text
          WHEN 'Zarchiwizowane' THEN 'ARCHIVED'
          WHEN 'Na Magazynie' THEN 'SENT_TO_WAREHOUSE'
          ELSE 'ACTIVE'
      END
    LIMIT 1
);

UPDATE "order_items"
SET "status_id" = (
    SELECT "id"
    FROM "workflow_statuses"
    WHERE "scope" = 'department_item'
      AND "code" = CASE "order_items"."status"::text
          WHEN 'Wycięte' THEN 'CUT'
          WHEN 'WyciÄ™te' THEN 'CUT'
          WHEN 'Arkusze' THEN 'SHEETS'
          WHEN 'W trakcie' THEN 'IN_PROGRESS'
          WHEN 'W trakcie cięcia' THEN 'CUTTING_IN_PROGRESS'
          WHEN 'W trakcie ciÄ™cia' THEN 'CUTTING_IN_PROGRESS'
          WHEN 'Gotowe' THEN 'DONE'
          WHEN 'Spakowane Magazyn' THEN 'PACKED_WAREHOUSE'
          ELSE NULL
      END
    LIMIT 1
)
WHERE "status" IS NOT NULL;

UPDATE "warehouse_orders"
SET "status_id" = (
    SELECT "id"
    FROM "workflow_statuses"
    WHERE "scope" = 'warehouse_order'
      AND "code" = CASE "warehouse_orders"."status"::text
          WHEN 'rozdzielone' THEN 'DISTRIBUTED'
          WHEN 'gotowe_do_wysylki' THEN 'READY_TO_SHIP'
          WHEN 'zaarchiwizowane' THEN 'ARCHIVED'
          ELSE 'IN_COLLECTION'
      END
    LIMIT 1
);

UPDATE "warehouse_order_items"
SET "status_id" = (
    SELECT "id"
    FROM "workflow_statuses"
    WHERE "scope" = 'warehouse_item'
      AND "code" = CASE "warehouse_order_items"."status"::text
          WHEN 'zebrane' THEN 'COLLECTED'
          ELSE 'NOT_COLLECTED'
      END
    LIMIT 1
);

ALTER TABLE "orders_rel" ALTER COLUMN "status_id" SET NOT NULL;
ALTER TABLE "warehouse_orders" ALTER COLUMN "status_id" SET NOT NULL;
ALTER TABLE "warehouse_order_items" ALTER COLUMN "status_id" SET NOT NULL;

DROP INDEX IF EXISTS "warehouse_orders_status_created_at_idx";
DROP INDEX IF EXISTS "warehouse_order_items_status_idx";

ALTER TABLE "orders_rel" DROP COLUMN "status";
ALTER TABLE "order_items" DROP COLUMN "status";
ALTER TABLE "warehouse_orders" DROP COLUMN "status";
ALTER TABLE "warehouse_order_items" DROP COLUMN "status";

CREATE INDEX "orders_rel_status_id_idx" ON "orders_rel"("status_id");
CREATE INDEX "order_items_status_id_idx" ON "order_items"("status_id");
CREATE INDEX "warehouse_orders_status_id_created_at_idx" ON "warehouse_orders"("status_id", "created_at");
CREATE INDEX "warehouse_order_items_status_id_idx" ON "warehouse_order_items"("status_id");

ALTER TABLE "orders_rel"
    ADD CONSTRAINT "orders_rel_status_id_fkey"
    FOREIGN KEY ("status_id") REFERENCES "workflow_statuses"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "order_items"
    ADD CONSTRAINT "order_items_status_id_fkey"
    FOREIGN KEY ("status_id") REFERENCES "workflow_statuses"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "warehouse_orders"
    ADD CONSTRAINT "warehouse_orders_status_id_fkey"
    FOREIGN KEY ("status_id") REFERENCES "workflow_statuses"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "warehouse_order_items"
    ADD CONSTRAINT "warehouse_order_items_status_id_fkey"
    FOREIGN KEY ("status_id") REFERENCES "workflow_statuses"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

DROP TYPE IF EXISTS "order_status";
DROP TYPE IF EXISTS "order_item_status";
DROP TYPE IF EXISTS "warehouse_order_status";
DROP TYPE IF EXISTS "warehouse_order_item_status";
