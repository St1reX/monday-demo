ALTER TABLE "order_items" ADD COLUMN "finished_at" TIMESTAMP(3);

ALTER TABLE "braki_shortages" ADD COLUMN "finished_at" TIMESTAMP(3);

CREATE TABLE "production_schedule_entries" (
    "id" SERIAL NOT NULL,
    "department_id" INTEGER NOT NULL,
    "work_date" DATE NOT NULL,
    "machine_name" TEXT NOT NULL,
    "person_name" TEXT NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "production_schedule_entries_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "order_items_finished_at_idx" ON "order_items"("finished_at");

CREATE INDEX "braki_shortages_finished_at_idx" ON "braki_shortages"("finished_at");

CREATE INDEX "production_schedule_entries_department_id_work_date_idx"
    ON "production_schedule_entries"("department_id", "work_date");

CREATE INDEX "production_schedule_entries_machine_name_idx"
    ON "production_schedule_entries"("machine_name");

ALTER TABLE "production_schedule_entries"
    ADD CONSTRAINT "production_schedule_entries_department_id_fkey"
    FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE CASCADE ON UPDATE CASCADE;
