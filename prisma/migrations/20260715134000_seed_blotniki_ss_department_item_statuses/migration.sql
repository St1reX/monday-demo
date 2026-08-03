WITH target_departments AS (
    SELECT "id", "slug"
    FROM "departments"
    WHERE "slug" IN ('blotniki', 'ss')
),
status_seed AS (
    SELECT *
    FROM (VALUES
        ('PRESSED', 'Wytłoczone', '#0f766e', 10, false),
        ('PRESSING_IN_PROGRESS', 'W trakcie tłoczenia', '#f59e0b', 20, false),
        ('WELDING_TODO', 'Do zgrzania', '#7c3aed', 30, false),
        ('PACKED', 'Spakowane', '#10b981', 40, false),
        ('READY_KAMIONKA', 'Do zabrania - Kamionka', '#2563eb', 50, false),
        ('READY_LASKOWA', 'Do zabrania - Laskowa', '#0ea5e9', 60, false),
        ('READY_GROSZEK', 'Do zabrania - Groszek', '#0284c7', 70, false),
        ('LASER_CUT', 'Wycięte laser', '#64748b', 80, false),
        ('CUTTING_IN_PROGRESS', 'W trakcie cięcia', '#1d4ed8', 90, false)
    ) AS seed("code", "label", "color", "sort_order", "is_terminal")
)
INSERT INTO "workflow_statuses" (
    "scope",
    "department_id",
    "code",
    "label",
    "color",
    "icon",
    "sort_order",
    "is_default",
    "is_terminal",
    "active",
    "updated_at"
)
SELECT
    'department_item',
    target_departments."id",
    status_seed."code",
    status_seed."label",
    status_seed."color",
    NULL,
    status_seed."sort_order",
    false,
    status_seed."is_terminal",
    true,
    NOW()
FROM target_departments
CROSS JOIN status_seed
ON CONFLICT ("scope", "department_id", "code")
WHERE "department_id" IS NOT NULL
DO UPDATE SET
    "label" = EXCLUDED."label",
    "color" = EXCLUDED."color",
    "sort_order" = EXCLUDED."sort_order",
    "is_terminal" = EXCLUDED."is_terminal",
    "active" = true,
    "updated_at" = NOW();
