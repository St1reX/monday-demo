ALTER TABLE "order_items"
    ADD COLUMN "laser_status" TEXT NOT NULL DEFAULT 'LASER_WAITING';

UPDATE "order_items"
SET "laser_status" = CASE workflow_statuses."code"
    WHEN 'CUT' THEN 'LASER_CUT'
    WHEN 'CUTTING_IN_PROGRESS' THEN 'LASER_IN_PROGRESS'
    ELSE 'LASER_WAITING'
END
FROM "workflow_statuses"
WHERE "order_items"."status_id" = workflow_statuses."id";

CREATE INDEX "order_items_laser_status_idx" ON "order_items"("laser_status");
