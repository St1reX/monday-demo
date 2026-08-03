INSERT INTO "workflow_statuses" ("scope", "code", "label", "color", "icon", "sort_order", "is_default", "is_terminal")
VALUES
    ('warehouse_order', 'NEW', 'Nowe', '#bfbfbf', 'sparkles', 10, true, false),
    ('warehouse_order', 'WAITING_FOR_LABELS', 'Oczekiwanie na naklejki', '#f97316', 'tag', 20, false, false),
    ('warehouse_order', 'PROBLEM', 'Problem', '#df2f4e', 'triangle-alert', 30, false, false),
    ('warehouse_order', 'READY_FOR_COLLECTION', 'Do zbierania', '#7650d6', 'list-checks', 40, false, false),
    ('warehouse_order', 'COLLECTING', 'Zbierane', '#f354be', 'package-search', 50, false, false),
    ('warehouse_order', 'IN_PRODUCTION_SHORTAGES', 'W produkcji - braki', '#f4a62a', 'factory', 60, false, false),
    ('warehouse_order', 'WAITING_FOR_TRANSPORT', 'Oczekuje na transport', '#125d66', 'truck', 70, false, false),
    ('warehouse_order', 'SHIPPED', 'Wysłane', '#0d8751', 'send', 80, false, true)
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

UPDATE "warehouse_orders"
SET "status_id" = mapped_status."id",
    "ready_at" = CASE
        WHEN old_status."code" = 'READY_TO_SHIP' AND "warehouse_orders"."ready_at" IS NULL THEN NOW()
        ELSE "warehouse_orders"."ready_at"
    END,
    "archived_at" = CASE
        WHEN old_status."code" = 'ARCHIVED' AND "warehouse_orders"."archived_at" IS NULL THEN NOW()
        ELSE "warehouse_orders"."archived_at"
    END
FROM "workflow_statuses" old_status
JOIN "workflow_statuses" mapped_status
    ON mapped_status."scope" = 'warehouse_order'
    AND mapped_status."department_id" IS NULL
    AND mapped_status."code" = CASE old_status."code"
        WHEN 'DISTRIBUTED' THEN 'IN_PRODUCTION_SHORTAGES'
        WHEN 'READY_TO_SHIP' THEN 'WAITING_FOR_TRANSPORT'
        WHEN 'ARCHIVED' THEN 'SHIPPED'
        ELSE 'NEW'
    END
WHERE "warehouse_orders"."status_id" = old_status."id"
  AND old_status."scope" = 'warehouse_order'
  AND old_status."code" IN ('IN_COLLECTION', 'DISTRIBUTED', 'READY_TO_SHIP', 'ARCHIVED');

DELETE FROM "workflow_statuses"
WHERE "scope" = 'warehouse_order'
  AND "code" IN ('IN_COLLECTION', 'DISTRIBUTED', 'READY_TO_SHIP', 'ARCHIVED');
