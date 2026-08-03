WITH target_department AS (
    SELECT "id"
    FROM "departments"
    WHERE "slug" = 'opaski'
),
status_seed AS (
    SELECT *
    FROM (VALUES
        ('MANUAL_WOODEN_DIE_PROFILING', 'Profilowanie ręczne - matryca drewniana', '#14b8a6', 160, false)
    ) AS seed("code", "label", "color", "sort_order", "is_terminal")
)
UPDATE "workflow_statuses"
SET "sort_order" = CASE "code"
        WHEN 'ARC_PROFILING' THEN 170
        WHEN 'MANDREL_BENDING' THEN 180
        WHEN 'HOLE_PRESSING' THEN 190
        WHEN 'BAND_RESISTANCE_WELDING' THEN 200
        WHEN 'MOUNTING_PLATES_RESISTANCE_WELDING' THEN 210
        WHEN 'RIVET_NUT_RIVETING' THEN 220
        WHEN 'SCREW_RESISTANCE_WELDING' THEN 230
        WHEN 'BAND_WELDING' THEN 240
        WHEN 'DONE' THEN 250
        ELSE "sort_order"
    END,
    "updated_at" = NOW()
WHERE "scope" = 'department_item'
  AND "department_id" = (SELECT "id" FROM target_department)
  AND "code" IN (
      'ARC_PROFILING',
      'MANDREL_BENDING',
      'HOLE_PRESSING',
      'BAND_RESISTANCE_WELDING',
      'MOUNTING_PLATES_RESISTANCE_WELDING',
      'RIVET_NUT_RIVETING',
      'SCREW_RESISTANCE_WELDING',
      'BAND_WELDING',
      'DONE'
  );

WITH target_department AS (
    SELECT "id"
    FROM "departments"
    WHERE "slug" = 'opaski'
),
status_seed AS (
    SELECT *
    FROM (VALUES
        ('MANUAL_WOODEN_DIE_PROFILING', 'Profilowanie ręczne - matryca drewniana', '#14b8a6', 160, false)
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
    target_department."id",
    status_seed."code",
    status_seed."label",
    status_seed."color",
    NULL,
    status_seed."sort_order",
    false,
    status_seed."is_terminal",
    true,
    NOW()
FROM target_department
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
