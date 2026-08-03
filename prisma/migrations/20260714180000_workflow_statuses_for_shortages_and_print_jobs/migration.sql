UPDATE "workflow_statuses"
SET "department_id" = (
    SELECT "id" FROM "departments" WHERE "slug" = 'progi' LIMIT 1
)
WHERE "scope" = 'department_item'
  AND "department_id" IS NULL;

INSERT INTO "workflow_statuses" ("scope", "code", "label", "color", "icon", "sort_order", "is_default", "is_terminal")
VALUES
    ('shortage', 'TODO', 'Do zrobienia', '#f59e0b', NULL, 10, true, false),
    ('shortage', 'PROMISED', 'Obiecane', '#2563eb', NULL, 20, false, false),
    ('shortage', 'CUT', 'Wycięte', '#6b7280', NULL, 30, false, false),
    ('shortage', 'DONE', 'Gotowe', '#10b981', NULL, 40, false, true),
    ('shortage', 'ARCHIVED', 'Zaarchiwizowane', '#64748b', NULL, 90, false, true),
    ('print_job', 'PENDING', 'Do pobrania', '#f59e0b', NULL, 10, true, false),
    ('print_job', 'CLAIMED', 'Pobrane', '#3b82f6', NULL, 20, false, false),
    ('print_job', 'COMPLETED', 'Zakończone', '#22c55e', NULL, 30, false, true),
    ('print_job', 'FAILED', 'Błąd', '#ef4444', NULL, 40, false, true)
ON CONFLICT DO NOTHING;

ALTER TABLE "braki_shortages" ADD COLUMN "status_id" INTEGER;
ALTER TABLE "print_jobs" ADD COLUMN "status_id" INTEGER;

UPDATE "braki_shortages"
SET "status_id" = (
    SELECT "id"
    FROM "workflow_statuses"
    WHERE "scope" = 'shortage'
      AND "department_id" IS NULL
      AND "code" = CASE
          WHEN "is_archived" = true THEN 'ARCHIVED'
          WHEN LOWER(COALESCE("braki_shortages"."status", '')) IN ('obiecane', 'promised') THEN 'PROMISED'
          WHEN LOWER(COALESCE("braki_shortages"."status", '')) IN ('wycięte', 'wyciete', 'cut') THEN 'CUT'
          WHEN LOWER(COALESCE("braki_shortages"."status", '')) IN ('gotowe', 'done', 'completed') THEN 'DONE'
          WHEN LOWER(COALESCE("braki_shortages"."status", '')) IN ('archived', 'zarchiwizowane', 'zaarchiwizowane') THEN 'ARCHIVED'
          ELSE 'TODO'
      END
    LIMIT 1
);

UPDATE "print_jobs"
SET "status_id" = (
    SELECT "id"
    FROM "workflow_statuses"
    WHERE "scope" = 'print_job'
      AND "department_id" IS NULL
      AND "code" = CASE LOWER(COALESCE("print_jobs"."status", 'pending'))
          WHEN 'claimed' THEN 'CLAIMED'
          WHEN 'completed' THEN 'COMPLETED'
          WHEN 'failed' THEN 'FAILED'
          ELSE 'PENDING'
      END
    LIMIT 1
);

ALTER TABLE "braki_shortages" ALTER COLUMN "status_id" SET NOT NULL;
ALTER TABLE "print_jobs" ALTER COLUMN "status_id" SET NOT NULL;

DROP INDEX IF EXISTS "idx_print_jobs_client_status";
DROP INDEX IF EXISTS "idx_print_jobs_department_status";

ALTER TABLE "braki_shortages" DROP COLUMN "status";
ALTER TABLE "print_jobs" DROP COLUMN "status";

CREATE INDEX "braki_shortages_status_id_idx" ON "braki_shortages"("status_id");
CREATE INDEX "idx_print_jobs_client_status" ON "print_jobs"("claimed_by_client_id", "status_id", "created_at");
CREATE INDEX "idx_print_jobs_department_status" ON "print_jobs"("department_id", "status_id", "created_at");

ALTER TABLE "braki_shortages"
    ADD CONSTRAINT "braki_shortages_status_id_fkey"
    FOREIGN KEY ("status_id") REFERENCES "workflow_statuses"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "print_jobs"
    ADD CONSTRAINT "print_jobs_status_id_fkey"
    FOREIGN KEY ("status_id") REFERENCES "workflow_statuses"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
