ALTER TABLE "order_pallets"
    ADD COLUMN "picked_up_by_id" INTEGER,
    ADD COLUMN "delivered_by_id" INTEGER,
    ADD COLUMN "ready_for_transport_at" TIMESTAMP(3),
    ADD COLUMN "picked_up_at" TIMESTAMP(3),
    ADD COLUMN "delivered_at" TIMESTAMP(3);

UPDATE "order_pallets"
SET "ready_for_transport_at" = "finished_at"
WHERE "ready" = true
  AND "ready_for_transport_at" IS NULL;

UPDATE "order_pallets"
SET "picked_up_at" = "finished_at"
FROM "workflow_statuses"
WHERE "order_pallets"."status_id" = "workflow_statuses"."id"
  AND "workflow_statuses"."scope" = 'pallet'
  AND "workflow_statuses"."code" = 'picked_up_by_driver'
  AND "order_pallets"."picked_up_at" IS NULL;

UPDATE "order_pallets"
SET "delivered_at" = "finished_at"
FROM "workflow_statuses"
WHERE "order_pallets"."status_id" = "workflow_statuses"."id"
  AND "workflow_statuses"."scope" = 'pallet'
  AND "workflow_statuses"."code" = 'delivered_by_driver'
  AND "order_pallets"."delivered_at" IS NULL;

CREATE INDEX "order_pallets_picked_up_by_id_idx" ON "order_pallets"("picked_up_by_id");
CREATE INDEX "order_pallets_delivered_by_id_idx" ON "order_pallets"("delivered_by_id");

ALTER TABLE "order_pallets"
    ADD CONSTRAINT "order_pallets_picked_up_by_id_fkey"
    FOREIGN KEY ("picked_up_by_id") REFERENCES "app_users"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "order_pallets"
    ADD CONSTRAINT "order_pallets_delivered_by_id_fkey"
    FOREIGN KEY ("delivered_by_id") REFERENCES "app_users"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;
