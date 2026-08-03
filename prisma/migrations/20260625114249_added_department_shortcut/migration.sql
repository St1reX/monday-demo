/*
  Warnings:

  - Added the required column `shortcut` to the `departments` table without a default value. This is not possible if the table is not empty.

*/
-- AlterTable
ALTER TABLE "departments" ADD COLUMN     "shortcut" TEXT NOT NULL;
