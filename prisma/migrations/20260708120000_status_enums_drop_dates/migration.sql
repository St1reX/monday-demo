CREATE TYPE "order_status" AS ENUM (
    'Aktywne',
    'Zarchiwizowane',
    'Wysłane do zamawiającego',
    'Wysłane na magazyn'
);

CREATE TYPE "order_item_status" AS ENUM (
    'Wycięte',
    'Arkusze',
    'W trakcie',
    'W trakcie cięcia',
    'Gotowe',
    'Spakowane Magazyn'
);

ALTER TABLE "orders_rel" ALTER COLUMN "status" DROP DEFAULT;

ALTER TABLE "orders_rel"
    ALTER COLUMN "status" TYPE "order_status"
    USING (
        CASE lower(trim(COALESCE("status", '')))
            WHEN 'archived' THEN 'Zarchiwizowane'
            WHEN 'archiwalne' THEN 'Zarchiwizowane'
            WHEN 'zarchiwizowane' THEN 'Zarchiwizowane'
            WHEN 'wysłane do zamawiającego' THEN 'Wysłane do zamawiającego'
            WHEN 'wyslane do zamawiającego' THEN 'Wysłane do zamawiającego'
            WHEN 'wyslane do zamawiajacego' THEN 'Wysłane do zamawiającego'
            WHEN 'magazyn' THEN 'Wysłane na magazyn'
            WHEN 'odebrane na magazynie' THEN 'Wysłane na magazyn'
            WHEN 'wysłane na magazyn' THEN 'Wysłane na magazyn'
            WHEN 'wyslane na magazyn' THEN 'Wysłane na magazyn'
            ELSE CASE WHEN "is_archived" = true THEN 'Zarchiwizowane' ELSE 'Aktywne' END
        END
    )::"order_status";

ALTER TABLE "orders_rel" ALTER COLUMN "status" SET DEFAULT 'Aktywne';
ALTER TABLE "orders_rel" ALTER COLUMN "status" SET NOT NULL;

ALTER TABLE "order_items"
    ALTER COLUMN "status" TYPE "order_item_status"
    USING (
        CASE trim(COALESCE("status", ''))
            WHEN 'Wycięte' THEN 'Wycięte'
            WHEN 'Arkusze' THEN 'Arkusze'
            WHEN 'W trakcie' THEN 'W trakcie'
            WHEN 'W trakcie cięcia' THEN 'W trakcie cięcia'
            WHEN 'Gotowe' THEN 'Gotowe'
            WHEN 'Spakowane Magazyn' THEN 'Spakowane Magazyn'
            ELSE NULL
        END
    )::"order_item_status";

ALTER TABLE "order_pallets" ADD COLUMN "finished_at" TIMESTAMP(3);

UPDATE "order_pallets"
SET "finished_at" = CURRENT_TIMESTAMP
WHERE "finished_at" IS NULL
  AND (
      lower(trim(COALESCE("status", ''))) = 'gotowe'
      OR "ready" = true
  );

ALTER TABLE "order_pallets" DROP COLUMN "status";

DROP TABLE IF EXISTS "dates";
