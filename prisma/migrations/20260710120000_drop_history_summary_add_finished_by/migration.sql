ALTER TABLE "order_items" ADD COLUMN "finished_by_id" INTEGER;

CREATE INDEX "order_items_finished_by_id_idx" ON "order_items"("finished_by_id");

ALTER TABLE "order_items"
    ADD CONSTRAINT "order_items_finished_by_id_fkey"
    FOREIGN KEY ("finished_by_id")
    REFERENCES "app_users"("id")
    ON DELETE SET NULL
    ON UPDATE CASCADE;

DROP TABLE "history";
DROP TABLE "summary";
