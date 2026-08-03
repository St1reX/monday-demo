-- DropForeignKey
ALTER TABLE "print_jobs" DROP CONSTRAINT "print_jobs_department_id_fkey";

-- AlterTable
ALTER TABLE "print_jobs" ADD COLUMN     "file_path" TEXT,
ALTER COLUMN "department_id" DROP NOT NULL,
ALTER COLUMN "sku_code" DROP NOT NULL,
ALTER COLUMN "quantity" DROP NOT NULL;

-- AddForeignKey
ALTER TABLE "print_jobs" ADD CONSTRAINT "print_jobs_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE SET NULL ON UPDATE CASCADE;
