ALTER TABLE "products" ADD COLUMN "assigned_to_id" INTEGER;

DO $$
DECLARE
    missing_targets TEXT;
BEGIN
    WITH legacy_map(source_name, target_username) AS (
        VALUES
            ('juryga', 'juryga'),
            ('Linia', 'Linia'),
            ('Krzysztof Stach', 'admin'),
            ('A.K', 'Adam Kopeć'),
            ('iwonabukowiec', 'iwonabukowiec'),
            ('Inne', 'Adam Kopeć'),
            ('P.B', 'Patryk'),
            ('Krzysiek Chełmecki', 'Krzysiek Chełmecki'),
            ('Laser', 'Laser'),
            ('Krzysiek', 'Krzysiek Chełmecki'),
            ('admin', 'admin'),
            ('Dawid Pławecki', 'Adam Kopeć'),
            ('łukasz03', 'łukasz03'),
            ('Patryk', 'Patryk'),
            ('Adam', 'Adam Kopeć'),
            ('Gilotyna', 'Gilotyna'),
            ('sfilipek', 'Adam Kopeć'),
            ('Adam Kopeć', 'Adam Kopeć')
    ),
    resolved AS (
        SELECT
            p."assigned_to",
            COALESCE(m.target_username, btrim(p."assigned_to")) AS target_username
        FROM "products" p
        LEFT JOIN legacy_map m ON lower(btrim(p."assigned_to")) = lower(m.source_name)
        WHERE NULLIF(btrim(p."assigned_to"), '') IS NOT NULL
    ),
    missing AS (
        SELECT DISTINCT r."assigned_to", r.target_username
        FROM resolved r
        LEFT JOIN "app_users" u ON u."username" = r.target_username
        WHERE u."id" IS NULL
    )
    SELECT string_agg(format('%s -> %s', "assigned_to", target_username), ', ')
    INTO missing_targets
    FROM missing;

    IF missing_targets IS NOT NULL THEN
        RAISE EXCEPTION 'Missing app_users for product assigned_to migration: %', missing_targets;
    END IF;
END $$;

WITH legacy_map(source_name, target_username) AS (
    VALUES
        ('juryga', 'juryga'),
        ('Linia', 'Linia'),
        ('Krzysztof Stach', 'admin'),
        ('A.K', 'Adam Kopeć'),
        ('iwonabukowiec', 'iwonabukowiec'),
        ('Inne', 'Adam Kopeć'),
        ('P.B', 'Patryk'),
        ('Krzysiek Chełmecki', 'Krzysiek Chełmecki'),
        ('Laser', 'Laser'),
        ('Krzysiek', 'Krzysiek Chełmecki'),
        ('admin', 'admin'),
        ('Dawid Pławecki', 'Adam Kopeć'),
        ('łukasz03', 'łukasz03'),
        ('Patryk', 'Patryk'),
        ('Adam', 'Adam Kopeć'),
        ('Gilotyna', 'Gilotyna'),
        ('sfilipek', 'Adam Kopeć'),
        ('Adam Kopeć', 'Adam Kopeć')
),
resolved AS (
    SELECT
        p."id",
        COALESCE(m.target_username, btrim(p."assigned_to")) AS target_username
    FROM "products" p
    LEFT JOIN legacy_map m ON lower(btrim(p."assigned_to")) = lower(m.source_name)
    WHERE NULLIF(btrim(p."assigned_to"), '') IS NOT NULL
)
UPDATE "products" p
SET "assigned_to_id" = u."id"
FROM resolved r
JOIN "app_users" u ON u."username" = r.target_username
WHERE p."id" = r."id";

ALTER TABLE "products" DROP COLUMN "assigned_to";

ALTER TABLE "products"
ADD CONSTRAINT "products_assigned_to_id_fkey"
FOREIGN KEY ("assigned_to_id") REFERENCES "app_users"("id")
ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "products_assigned_to_id_idx" ON "products"("assigned_to_id");
