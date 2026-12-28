-- Approve signups by hand: on / off (docs/design/signup-approval.md). On, as before, until
-- the operator switches it off with payments live (B7).
ALTER TABLE "BillingSettings" ADD COLUMN "approveSignupsByHand" BOOLEAN NOT NULL DEFAULT true;
