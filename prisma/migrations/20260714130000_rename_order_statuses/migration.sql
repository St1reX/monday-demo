UPDATE "orders_rel"
SET "status" = 'Zarchiwizowane',
    "is_archived" = true,
    "legacy_tab" = 'archive_orders'
WHERE "status" IN ('Wysłane do zamawiającego', 'Wysłane na magazyn');

ALTER TYPE "order_status" RENAME VALUE 'Aktywne' TO 'Na Produkcji';
ALTER TYPE "order_status" RENAME VALUE 'Wysłane na magazyn' TO 'Na Magazynie';

ALTER TABLE "orders_rel" ALTER COLUMN "status" DROP DEFAULT;
ALTER TYPE "order_status" RENAME TO "order_status_old";
CREATE TYPE "order_status" AS ENUM ('Na Produkcji', 'Zarchiwizowane', 'Na Magazynie');
ALTER TABLE "orders_rel"
    ALTER COLUMN "status" TYPE "order_status"
    USING "status"::text::"order_status";
ALTER TABLE "orders_rel" ALTER COLUMN "status" SET DEFAULT 'Na Produkcji';
DROP TYPE "order_status_old";
