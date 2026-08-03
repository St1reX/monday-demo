/*
  Warnings:

  - The `active` column on the `departments` table would be dropped and recreated. This will lead to data loss if there is data in the column.
  - The `active` column on the `print_clients` table would be dropped and recreated. This will lead to data loss if there is data in the column.
  - The `is_color` column on the `print_jobs` table would be dropped and recreated. This will lead to data loss if there is data in the column.
  - The `is_ticket` column on the `projects_tasks` table would be dropped and recreated. This will lead to data loss if there is data in the column.

*/
-- AlterTable
ALTER TABLE "announcements" ALTER COLUMN "target" SET DEFAULT 'all',
ALTER COLUMN "target" SET DATA TYPE TEXT;

-- AlterTable
ALTER TABLE "archive_orders" ALTER COLUMN "data" SET DATA TYPE TEXT;

-- AlterTable
ALTER TABLE "archive_orders_blotniki" ALTER COLUMN "data" SET DATA TYPE TEXT;

-- AlterTable
ALTER TABLE "archive_orders_opaski" ALTER COLUMN "data" SET DATA TYPE TEXT;

-- AlterTable
ALTER TABLE "braki_archive_orders" ALTER COLUMN "data" SET DATA TYPE TEXT;

-- AlterTable
ALTER TABLE "braki_archive_orders_blotniki" ALTER COLUMN "data" SET DATA TYPE TEXT;

-- AlterTable
ALTER TABLE "braki_archive_orders_opaski" ALTER COLUMN "data" SET DATA TYPE TEXT;

-- AlterTable
ALTER TABLE "braki_stats" ALTER COLUMN "data" SET DATA TYPE TEXT;

-- AlterTable
ALTER TABLE "company_stats" ALTER COLUMN "data" SET DATA TYPE TEXT;

-- AlterTable
ALTER TABLE "config" ALTER COLUMN "data" SET DATA TYPE TEXT;

-- AlterTable
ALTER TABLE "cutting_pallets" ALTER COLUMN "data" SET DATA TYPE TEXT;

-- AlterTable
ALTER TABLE "departments" DROP COLUMN "active",
ADD COLUMN     "active" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "history" ALTER COLUMN "data" SET DATA TYPE TEXT;

-- AlterTable
ALTER TABLE "laser_history" ALTER COLUMN "order_data" SET DATA TYPE TEXT;

-- AlterTable
ALTER TABLE "missing_items" ALTER COLUMN "data" SET DATA TYPE TEXT;

-- AlterTable
ALTER TABLE "orders" ALTER COLUMN "data" SET DATA TYPE TEXT;

-- AlterTable
ALTER TABLE "orders_list" ALTER COLUMN "data" SET DATA TYPE TEXT;

-- AlterTable
ALTER TABLE "orders_list_blotniki" ALTER COLUMN "data" SET DATA TYPE TEXT;

-- AlterTable
ALTER TABLE "orders_list_opaski" ALTER COLUMN "data" SET DATA TYPE TEXT;

-- AlterTable
ALTER TABLE "palletCounter" ALTER COLUMN "data" SET DATA TYPE TEXT;

-- AlterTable
ALTER TABLE "pallets" ALTER COLUMN "data" SET DATA TYPE TEXT;

-- AlterTable
ALTER TABLE "print_clients" DROP COLUMN "active",
ADD COLUMN     "active" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "print_jobs" DROP COLUMN "is_color",
ADD COLUMN     "is_color" INTEGER NOT NULL DEFAULT 0,
ALTER COLUMN "payload_json" SET DATA TYPE TEXT;

-- AlterTable
ALTER TABLE "productPersonMap" ALTER COLUMN "data" SET DATA TYPE TEXT;

-- AlterTable
ALTER TABLE "projects_activity_log" ALTER COLUMN "details" SET DATA TYPE TEXT;

-- AlterTable
ALTER TABLE "projects_tasks" DROP COLUMN "is_ticket",
ADD COLUMN     "is_ticket" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "rolls" ALTER COLUMN "data" SET DATA TYPE TEXT;

-- AlterTable
ALTER TABLE "ss_history" ALTER COLUMN "order_data" SET DATA TYPE TEXT;

-- AlterTable
ALTER TABLE "summary" ALTER COLUMN "data" SET DATA TYPE TEXT;

-- AlterTable
ALTER TABLE "tasks" ALTER COLUMN "data" SET DATA TYPE TEXT;
