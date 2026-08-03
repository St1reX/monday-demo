ALTER TABLE "warehouse_order_items"
    ADD COLUMN IF NOT EXISTS "error_reason" TEXT;

INSERT INTO "workflow_statuses" ("scope", "code", "label", "color", "icon", "sort_order", "is_default", "is_terminal")
VALUES
    ('warehouse_item', 'ERROR', 'Błąd', '#dc2626', 'triangle-alert', 50, false, false)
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
