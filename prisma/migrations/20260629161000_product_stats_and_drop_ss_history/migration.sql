CREATE TABLE "product_stats" (
    "id" SERIAL NOT NULL,
    "product_id" INTEGER NOT NULL,
    "total_from_shortages" INTEGER NOT NULL DEFAULT 0,
    "total_from_wholesale" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "product_stats_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "product_stats_product_id_key" UNIQUE ("product_id")
);

CREATE INDEX "product_stats_total_from_shortages_idx" ON "product_stats"("total_from_shortages");
CREATE INDEX "product_stats_total_from_wholesale_idx" ON "product_stats"("total_from_wholesale");

ALTER TABLE "product_stats"
    ADD CONSTRAINT "product_stats_product_id_fkey"
    FOREIGN KEY ("product_id")
    REFERENCES "products"("id")
    ON DELETE CASCADE
    ON UPDATE CASCADE;

DROP TABLE "braki_stats";
DROP TABLE "company_stats";
DROP TABLE "ss_history";
