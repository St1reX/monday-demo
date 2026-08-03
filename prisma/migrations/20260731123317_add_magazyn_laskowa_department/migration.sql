INSERT INTO "departments" (
    "slug",
    "name",
    "shortcut",
    "active",
    "created_at",
    "updated_at"
)
VALUES (
    'magazyn-laskowa',
    'Magazyn Laskowa',
    'ML',
    1,
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP
)
ON CONFLICT ("slug") DO UPDATE
SET
    "name" = EXCLUDED."name",
    "shortcut" = EXCLUDED."shortcut",
    "active" = EXCLUDED."active",
    "updated_at" = CURRENT_TIMESTAMP;