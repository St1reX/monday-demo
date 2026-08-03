CREATE TABLE "order_contractors" (
    "id" SERIAL NOT NULL,
    "department_id" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "photo" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "order_contractors_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "orders_rel" ADD COLUMN "contractor_id" INTEGER;

CREATE UNIQUE INDEX "order_contractors_department_id_name_key"
    ON "order_contractors"("department_id", "name");

CREATE INDEX "idx_order_contractors_department_active_sort"
    ON "order_contractors"("department_id", "active", "sort_order");

CREATE INDEX "orders_rel_contractor_id_idx" ON "orders_rel"("contractor_id");

ALTER TABLE "order_contractors"
    ADD CONSTRAINT "order_contractors_department_id_fkey"
    FOREIGN KEY ("department_id") REFERENCES "departments"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "orders_rel"
    ADD CONSTRAINT "orders_rel_contractor_id_fkey"
    FOREIGN KEY ("contractor_id") REFERENCES "order_contractors"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;
