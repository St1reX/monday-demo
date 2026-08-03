ALTER TABLE "warehouse_orders"
    ADD COLUMN "public_share_token" TEXT;

UPDATE "warehouse_orders"
SET "public_share_token" = LOWER(
    SUBSTRING(seed FROM 1 FOR 8) || '-' ||
    SUBSTRING(seed FROM 9 FOR 4) || '-4' ||
    SUBSTRING(seed FROM 14 FOR 3) || '-' ||
    SUBSTRING('89ab' FROM (FLOOR(RANDOM() * 4)::INTEGER + 1) FOR 1) ||
    SUBSTRING(seed FROM 18 FOR 3) || '-' ||
    SUBSTRING(seed FROM 21 FOR 12)
)
FROM (
    SELECT
        "id",
        MD5("id"::TEXT || '-' || "order_number" || '-' || CLOCK_TIMESTAMP()::TEXT || '-' || RANDOM()::TEXT) AS seed
    FROM "warehouse_orders"
) AS generated_tokens
WHERE "warehouse_orders"."id" = generated_tokens."id";

ALTER TABLE "warehouse_orders"
    ALTER COLUMN "public_share_token" SET NOT NULL;

CREATE UNIQUE INDEX "warehouse_orders_public_share_token_key"
    ON "warehouse_orders"("public_share_token");
