CREATE TABLE "lasers" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "lasers_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "lasers_name_key" ON "lasers"("name");

INSERT INTO "lasers" ("name", "sort_order")
VALUES
    ('Laser Groszek', 10),
    ('Laser Kamionka', 20),
    ('Laser Laskowa', 30)
ON CONFLICT ("name") DO NOTHING;

INSERT INTO "lasers" ("name", "sort_order")
SELECT DISTINCT TRIM("laser"), 100
FROM "order_items"
WHERE "laser" IS NOT NULL
  AND TRIM("laser") <> ''
  AND LOWER(TRIM("laser")) <> 'brak'
  AND TRIM("laser") <> '--'
  AND TRIM("laser") <> '-- Brak --'
ON CONFLICT ("name") DO NOTHING;

ALTER TABLE "order_items" ADD COLUMN "laser_id" INTEGER;
ALTER TABLE "braki_shortages" ADD COLUMN "laser_id" INTEGER;
ALTER TABLE "laser_history" ADD COLUMN "laser_id" INTEGER;

UPDATE "order_items"
SET "laser_id" = "lasers"."id"
FROM "lasers"
WHERE TRIM("order_items"."laser") = "lasers"."name";

UPDATE "laser_history"
SET "laser_id" = "lasers"."id"
FROM "lasers"
WHERE TRIM("laser_history"."laser_type") = "lasers"."name";

CREATE INDEX "order_items_laser_id_idx" ON "order_items"("laser_id");
CREATE INDEX "braki_shortages_laser_id_idx" ON "braki_shortages"("laser_id");
CREATE INDEX "laser_history_laser_id_idx" ON "laser_history"("laser_id");

ALTER TABLE "order_items"
    ADD CONSTRAINT "order_items_laser_id_fkey"
    FOREIGN KEY ("laser_id") REFERENCES "lasers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "braki_shortages"
    ADD CONSTRAINT "braki_shortages_laser_id_fkey"
    FOREIGN KEY ("laser_id") REFERENCES "lasers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "laser_history"
    ADD CONSTRAINT "laser_history_laser_id_fkey"
    FOREIGN KEY ("laser_id") REFERENCES "lasers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "order_items" DROP COLUMN "laser";
