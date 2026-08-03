WITH target_departments AS (
    SELECT "id", "slug"
    FROM "departments"
    WHERE "slug" IN ('blotniki', 'ss')
),
status_colors AS (
    SELECT *
    FROM (VALUES
        ('PRESSED', '#0f766e'),
        ('PRESSING_IN_PROGRESS', '#f59e0b'),
        ('WELDING_TODO', '#7c3aed'),
        ('PACKED', '#10b981'),
        ('READY_KAMIONKA', '#2563eb'),
        ('READY_LASKOWA', '#dc2626'),
        ('READY_GROSZEK', '#0891b2'),
        ('LASER_CUT', '#64748b'),
        ('CUTTING_IN_PROGRESS', '#ea580c')
    ) AS colors("code", "color")
)
UPDATE "workflow_statuses"
SET "color" = status_colors."color",
    "updated_at" = NOW()
FROM target_departments, status_colors
WHERE "workflow_statuses"."scope" = 'department_item'
  AND "workflow_statuses"."department_id" = target_departments."id"
  AND "workflow_statuses"."code" = status_colors."code";

UPDATE "order_items"
SET "status_id" = done_status."id",
    "updated_at" = NOW()
FROM "orders_rel", "departments", "workflow_statuses" packed_status, "workflow_statuses" done_status
WHERE "order_items"."order_id" = "orders_rel"."id"
  AND "departments"."id" = "orders_rel"."department_id"
  AND "departments"."slug" = 'progi'
  AND packed_status."id" = "order_items"."status_id"
  AND packed_status."scope" = 'department_item'
  AND packed_status."code" = 'PACKED_WAREHOUSE'
  AND done_status."scope" = 'department_item'
  AND done_status."department_id" IS NULL
  AND done_status."code" = 'DONE';

UPDATE "workflow_statuses"
SET "active" = false,
    "updated_at" = NOW()
WHERE "scope" = 'department_item'
  AND "code" = 'PACKED_WAREHOUSE'
  AND (
      "department_id" IS NULL
      OR "department_id" IN (
          SELECT "id"
          FROM "departments"
          WHERE "slug" = 'progi'
      )
  );
