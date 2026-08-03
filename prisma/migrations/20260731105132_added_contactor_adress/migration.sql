/*
  Warnings:

  - You are about to drop the column `order_id` on the `order_pallets` table. All the data in the column will be lost.
  - You are about to drop the `rolls` table. If the table is not empty, all the data it contains will be lost.

*/
-- DropForeignKey
ALTER TABLE "order_pallets" DROP CONSTRAINT "order_pallets_order_id_fkey";

-- DropIndex
DROP INDEX "order_pallets_order_id_idx";

-- DropIndex
DROP INDEX "order_pallets_order_id_name_key";

-- DropIndex
DROP INDEX "products_department_id_sku_code_key";

-- AlterTable
ALTER TABLE "order_contractors" ADD COLUMN     "building_number" TEXT,
ADD COLUMN     "city" TEXT,
ADD COLUMN     "country" TEXT NOT NULL DEFAULT 'PL',
ADD COLUMN     "postal_code" TEXT,
ADD COLUMN     "street" TEXT;

-- AlterTable
ALTER TABLE "order_pallets" DROP COLUMN "order_id";

-- DropTable
DROP TABLE "rolls";

-- RenameIndex
ALTER INDEX "chat_private_messages_recipient_user_id_sender_user_id_created_" RENAME TO "chat_private_messages_recipient_user_id_sender_user_id_crea_idx";

-- RenameIndex
ALTER INDEX "chat_private_messages_sender_user_id_recipient_user_id_created_" RENAME TO "chat_private_messages_sender_user_id_recipient_user_id_crea_idx";
