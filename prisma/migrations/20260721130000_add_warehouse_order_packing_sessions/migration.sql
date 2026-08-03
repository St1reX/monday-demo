CREATE TABLE "warehouse_order_packing_sessions" (
    "id" SERIAL NOT NULL,
    "warehouse_order_id" INTEGER NOT NULL,
    "user_id" INTEGER NOT NULL,
    "started_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ended_at" TIMESTAMP(3),

    CONSTRAINT "warehouse_order_packing_sessions_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "warehouse_order_packing_sessions_warehouse_order_id_user_id_key"
    ON "warehouse_order_packing_sessions"("warehouse_order_id", "user_id");

CREATE INDEX "warehouse_order_packing_sessions_user_id_idx"
    ON "warehouse_order_packing_sessions"("user_id");

CREATE INDEX "warehouse_order_packing_sessions_started_at_idx"
    ON "warehouse_order_packing_sessions"("started_at");

CREATE INDEX "warehouse_order_packing_sessions_ended_at_idx"
    ON "warehouse_order_packing_sessions"("ended_at");

ALTER TABLE "warehouse_order_packing_sessions"
    ADD CONSTRAINT "warehouse_order_packing_sessions_warehouse_order_id_fkey"
    FOREIGN KEY ("warehouse_order_id") REFERENCES "warehouse_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "warehouse_order_packing_sessions"
    ADD CONSTRAINT "warehouse_order_packing_sessions_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "app_users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
