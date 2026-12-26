-- B6a: a shop's own deal (its own monthly chat messages and features, and why)
ALTER TABLE "Subscription" ADD COLUMN "dealMessages" INTEGER,
ADD COLUMN "dealFeatures" "TenantFeature"[] DEFAULT ARRAY[]::"TenantFeature"[],
ADD COLUMN "dealNote" TEXT;
