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
VALUES
    ('pallet', 'in_progress', 'W trakcie', '#64748b', 'package', 10, true, false),
    ('pallet', 'waiting_for_driver_pickup', 'Czeka na odbiór kierowcy', '#f59e0b', 'truck', 20, false, false),
    ('pallet', 'picked_up_by_driver', 'Odebrana przez kierowcę', '#2563eb', 'route', 30, false, false),
    ('pallet', 'delivered_by_driver', 'Dostarczona przez kierowcę', '#10b981', 'check-circle-2', 40, false, true)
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
    "updated_at" = CURRENT_TIMESTAMP;

ALTER TABLE "order_pallets" ADD COLUMN "status_id" INTEGER;

UPDATE "order_pallets"
SET "status_id" = workflow_statuses."id"
FROM "workflow_statuses"
WHERE workflow_statuses."scope" = 'pallet'
  AND workflow_statuses."department_id" IS NULL
  AND workflow_statuses."code" = CASE
      WHEN "order_pallets"."ready" = true THEN 'waiting_for_driver_pickup'
      ELSE 'in_progress'
  END;

ALTER TABLE "order_pallets" ALTER COLUMN "status_id" SET NOT NULL;

CREATE INDEX "order_pallets_status_id_idx" ON "order_pallets"("status_id");

ALTER TABLE "order_pallets"
    ADD CONSTRAINT "order_pallets_status_id_fkey"
    FOREIGN KEY ("status_id") REFERENCES "workflow_statuses"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
