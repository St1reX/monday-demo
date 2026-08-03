ALTER TABLE "braki_shortages"
ADD COLUMN "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

CREATE INDEX "braki_shortages_updated_at_idx" ON "braki_shortages"("updated_at");
