-- Demo shops (docs/design/go-to-market.md M3): a shop marked as a demo until it is
-- handed over, deleted after this time otherwise
ALTER TABLE "Tenant" ADD COLUMN "demoUntil" TIMESTAMP(3);

CREATE INDEX "Tenant_demoUntil_idx" ON "Tenant"("demoUntil");

-- The plan every demo is on: the chat only, a small allowance, never offered at signup.
-- Data like every plan (the Plans screen edits it); a database that has it keeps its own.
INSERT INTO "Plan" ("key", "name", "features", "monthlyMessages", "offered", "position", "updatedAt")
VALUES ('demo', 'Demo', ARRAY['chat']::"TenantFeature"[], 50, false, 10, now())
ON CONFLICT ("key") DO NOTHING;
