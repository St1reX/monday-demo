WITH target_departments AS (
    SELECT "id", "slug"
    FROM "departments"
    WHERE "slug" = 'opaski'
),
status_seed AS (
    SELECT *
    FROM (VALUES
        ('BANDS_GUILLOTINE_CUT', 'Cięcie gilotyna opaski', '#dc2626', 10, false),
        ('MOUNTING_PLATES_GUILLOTINE_CUT', 'Cięcie gilotyna blaszki (mocowania)', '#ea580c', 20, false),
        ('BANDS_LASKOWA_LASER_CUTTING', 'Cięcie laser Laskowa opaski', '#2563eb', 30, false),
        ('MOUNTING_PLATES_LASKOWA_LASER_CUTTING', 'Cięcie laser Laskowa blaszki (mocowania)', '#7c3aed', 40, false),
        ('LASER_CUT', 'Wycięte laser', '#16a34a', 50, false),
        ('PIPE_SAW_CUTTING', 'Cięcie przecinarką do rur', '#0891b2', 60, false),
        ('ROD_CUTTING', 'Cięcie prętów', '#4f46e5', 70, false),
        ('THREADED_ROD_CUTTING', 'Cięcie prętów gwintowanych', '#9333ea', 80, false),
        ('INITIAL_BENDING', 'Zaginanie wstępne', '#ca8a04', 90, false),
        ('FINAL_BENDING', 'Zaginanie właściwe', '#d97706', 100, false),
        ('FLATTENING_PRESSING', 'Zapłaszczanie - tłoczenie', '#be123c', 110, false),
        ('MOUNTING_PLATES_BENDING', 'Zaginanie blaszek mocowań', '#c2410c', 120, false),
        ('BAND_ROLLING', 'Zawijanie opasek', '#0d9488', 130, false),
        ('BAND_PRESSING', 'Tłoczenie opasek', '#059669', 140, false),
        ('MOUNTING_PLATES_PRESSING', 'Tłoczenie blaszek (mocowań)', '#65a30d', 150, false),
        ('ARC_PROFILING', 'Profilowanie łuków', '#0284c7', 160, false),
        ('MANDREL_BENDING', 'Zaginanie zaginarką trzpieniową', '#0369a1', 170, false),
        ('HOLE_PRESSING', 'Tłoczenie otworów', '#475569', 180, false),
        ('BAND_RESISTANCE_WELDING', 'Zgrzewanie opasek', '#b91c1c', 190, false),
        ('MOUNTING_PLATES_RESISTANCE_WELDING', 'Zgrzewanie blaszek (mocowań)', '#9f1239', 200, false),
        ('RIVET_NUT_RIVETING', 'Nitowanie nitonakrętek', '#6d28d9', 210, false),
        ('SCREW_RESISTANCE_WELDING', 'Zgrzewanie śrub', '#1d4ed8', 220, false),
        ('BAND_WELDING', 'Spawanie opasek', '#991b1b', 230, false),
        ('DONE', 'Gotowe do malowania', '#10b981', 240, true)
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
