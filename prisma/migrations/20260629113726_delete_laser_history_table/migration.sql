/*
  Warnings:

  - You are about to drop the `laser_history` table. If the table is not empty, all the data it contains will be lost.

*/
-- DropForeignKey
ALTER TABLE "laser_history" DROP CONSTRAINT "laser_history_laser_id_fkey";

-- AlterTable
ALTER TABLE "braki_shortages" ADD COLUMN     "cut_at" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "order_items" ADD COLUMN     "cut_at" TIMESTAMP(3);

-- DropTable
DROP TABLE "laser_history";

-- CreateIndex
CREATE INDEX "braki_shortages_cut_at_idx" ON "braki_shortages"("cut_at");

-- CreateIndex
CREATE INDEX "order_items_cut_at_idx" ON "order_items"("cut_at");
