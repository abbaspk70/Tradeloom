-- Signups wait for approval (docs/design/signup-approval.md). Shops that exist are
-- approved; from now on a new tenant starts pending.
CREATE TYPE "TenantApproval" AS ENUM ('pending', 'approved', 'rejected');

ALTER TABLE "Tenant" ADD COLUMN "approval" "TenantApproval" NOT NULL DEFAULT 'approved',
ADD COLUMN "reviewedAt" TIMESTAMP(3);

ALTER TABLE "Tenant" ALTER COLUMN "approval" SET DEFAULT 'pending';
