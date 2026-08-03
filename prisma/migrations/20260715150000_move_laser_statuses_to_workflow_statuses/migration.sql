INSERT INTO "workflow_statuses" ("scope", "code", "label", "color", "icon", "sort_order", "is_default", "is_terminal")
VALUES
    ('laser', 'LASER_WAITING', 'Do cięcia', '#f59e0b', 'timer', 10, true, false),
    ('laser', 'LASER_IN_PROGRESS', 'W trakcie cięcia', '#2563eb', 'scissors', 20, false, false),
    ('laser', 'LASER_CUT', 'Wycięte', '#10b981', 'check', 30, false, true)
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

ALTER TABLE "order_items"
    ADD COLUMN "laser_status_id" INTEGER;

UPDATE "order_items"
SET "laser_status_id" = workflow_statuses."id"
FROM "workflow_statuses"
WHERE workflow_statuses."scope" = 'laser'
  AND workflow_statuses."department_id" IS NULL
  AND workflow_statuses."code" = COALESCE(NULLIF("order_items"."laser_status", ''), 'LASER_WAITING');

UPDATE "order_items"
SET "laser_status_id" = workflow_statuses."id"
FROM "workflow_statuses"
WHERE "order_items"."laser_status_id" IS NULL
  AND workflow_statuses."scope" = 'laser'
  AND workflow_statuses."department_id" IS NULL
  AND workflow_statuses."code" = 'LASER_WAITING';

ALTER TABLE "order_items"
    ALTER COLUMN "laser_status_id" SET NOT NULL;

ALTER TABLE "order_items"
    ADD CONSTRAINT "order_items_laser_status_id_fkey"
    FOREIGN KEY ("laser_status_id") REFERENCES "workflow_statuses"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

DROP INDEX IF EXISTS "order_items_laser_status_idx";
CREATE INDEX "order_items_laser_status_id_idx" ON "order_items"("laser_status_id");

ALTER TABLE "order_items"
    DROP COLUMN "laser_status";
