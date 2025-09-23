/*
  Warnings:

  - The `tags` column on the `Faq` table would be dropped and recreated. This will lead to data loss if there is data in the column.

*/
-- AlterTable
ALTER TABLE "public"."Faq" DROP COLUMN "tags",
ADD COLUMN     "tags" TEXT[];
