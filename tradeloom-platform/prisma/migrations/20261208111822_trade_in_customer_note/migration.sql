-- CreateEnum
CREATE TYPE "TradeInReturnMethod" AS ENUM ('post', 'pickup');

-- AlterTable
ALTER TABLE "TradeInRequest" ADD COLUMN     "customerNote" TEXT,
ADD COLUMN     "returnMethod" "TradeInReturnMethod";
