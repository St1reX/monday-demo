INSERT INTO "workflow_statuses" (
    "scope",
    "code",
    "label",
    "color",
    "icon",
    "sort_order",
    "is_default",
    "is_terminal"
)
SELECT *
FROM (VALUES
    ('warehouse_package', 'NOT_READY', 'Niegotowa', '#f59e0b', 'package-open', 10, true, false),
    ('warehouse_package', 'READY', 'Gotowa', '#16a34a', 'package-check', 20, false, true)
) AS seed("scope", "code", "label", "color", "icon", "sort_order", "is_default", "is_terminal")
WHERE NOT EXISTS (
    SELECT 1
    FROM "workflow_statuses"
    WHERE "workflow_statuses"."scope" = seed."scope"
      AND "workflow_statuses"."department_id" IS NULL
      AND "workflow_statuses"."code" = seed."code"
);

ALTER TABLE "warehouse_order_packages"
    ADD COLUMN "status_id" INTEGER;

UPDATE "warehouse_order_packages"
SET "status_id" = workflow_statuses."id"
FROM "workflow_statuses"
WHERE workflow_statuses."scope" = 'warehouse_package'
  AND workflow_statuses."department_id" IS NULL
  AND workflow_statuses."code" = 'NOT_READY'
  AND "warehouse_order_packages"."status_id" IS NULL;

ALTER TABLE "warehouse_order_packages"
    ALTER COLUMN "status_id" SET NOT NULL;

CREATE INDEX "warehouse_order_packages_status_id_idx"
    ON "warehouse_order_packages"("status_id");

ALTER TABLE "warehouse_order_packages"
    ADD CONSTRAINT "warehouse_order_packages_status_id_fkey"
    FOREIGN KEY ("status_id") REFERENCES "workflow_statuses"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
