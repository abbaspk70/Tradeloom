-- AlterTable
ALTER TABLE "Service" ADD COLUMN "campaignEndsAt" TIMESTAMP(3),
ADD COLUMN "campaignPrice" DECIMAL(10,2),
ADD COLUMN "campaignStartsAt" TIMESTAMP(3);
