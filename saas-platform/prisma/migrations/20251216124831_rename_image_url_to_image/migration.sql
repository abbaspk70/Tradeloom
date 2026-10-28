/*
  Warnings:

  - You are about to drop the column `imageUrl` on the `nodes` table. All the data in the column will be lost.

*/
-- AlterTable
ALTER TABLE "nodes" DROP COLUMN "imageUrl",
ADD COLUMN     "image" TEXT;
