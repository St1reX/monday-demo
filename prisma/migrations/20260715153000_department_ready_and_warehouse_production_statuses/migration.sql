INSERT INTO "workflow_statuses" ("scope", "code", "label", "color", "icon", "sort_order", "is_default", "is_terminal")
VALUES
    ('department_order', 'ACTIVE', 'Niegotowe', '#f59e0b', 'clock', 10, true, false),
    ('department_order', 'SENT_TO_WAREHOUSE', 'Gotowe', '#10b981', 'check-circle', 20, false, true),
    ('warehouse_item', 'IN_PRODUCTION', 'W trakcie produkcji', '#2563eb', 'factory', 30, false, false),
    ('warehouse_item', 'PRODUCTION_READY', 'Gotowe na produkcji', '#10b981', 'check-circle', 40, false, true)
ON CONFLICT ("scope", "code")
WHERE "department_id" IS NULL
DO UPDATE SET
    "label" = EXCLUDED."label",
    "color" = EXCLUDED."color",
    "icon" = EXCLUDED."icon",
    "sort_order" = EXCLUDED."sort_order",
    "is_default" = EXCLUDED."is_default",
    "is_terminal" = EXCLUDED."is_terminal",
    "active" = true,
    "updated_at" = NOW();

ALTER TABLE "orders_rel"
    ADD COLUMN IF NOT EXISTS "status_id" INTEGER;

UPDATE "orders_rel"
SET "status_id" = workflow_statuses."id"
FROM "workflow_statuses"
WHERE "orders_rel"."status_id" IS NULL
  AND workflow_statuses."scope" = 'department_order'
  AND workflow_statuses."department_id" IS NULL
  AND workflow_statuses."code" = CASE
      WHEN "orders_rel"."is_archived" = true THEN 'SENT_TO_WAREHOUSE'
      ELSE 'ACTIVE'
  END;

ALTER TABLE "orders_rel"
    ADD CONSTRAINT "orders_rel_status_id_fkey"
    FOREIGN KEY ("status_id") REFERENCES "workflow_statuses"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX IF NOT EXISTS "orders_rel_status_id_idx" ON "orders_rel"("status_id");

UPDATE "workflow_statuses"
SET "active" = false,
    "updated_at" = NOW()
WHERE "scope" = 'department_item'
  AND "code" = 'PACKED_WAREHOUSE'
  AND "department_id" IS NULL;

UPDATE "workflow_statuses"
SET "is_terminal" = true,
    "updated_at" = NOW()
WHERE "scope" = 'department_item'
  AND "code" = 'PACKED'
  AND "department_id" IS NOT NULL;

UPDATE "order_items"
SET "finished_at" = COALESCE("order_items"."finished_at", NOW())
FROM "workflow_statuses"
WHERE "order_items"."status_id" = "workflow_statuses"."id"
  AND "workflow_statuses"."scope" = 'department_item'
  AND "workflow_statuses"."is_terminal" = true
  AND "order_items"."finished_at" IS NULL;
