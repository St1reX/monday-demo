ALTER TABLE "orders_rel" DROP CONSTRAINT IF EXISTS "orders_rel_status_id_fkey";
DROP INDEX IF EXISTS "orders_rel_status_id_idx";
ALTER TABLE "orders_rel" DROP COLUMN IF EXISTS "status_id";

DELETE FROM "workflow_statuses"
WHERE "scope" = 'department_order';
