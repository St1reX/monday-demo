ALTER TABLE "braki_shortages"
    ADD COLUMN IF NOT EXISTS "created_by" TEXT,
    ADD COLUMN IF NOT EXISTS "created_by_nick" TEXT,
    ADD COLUMN IF NOT EXISTS "archived_at" TIMESTAMP(3);
