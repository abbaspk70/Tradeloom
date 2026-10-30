-- Store the provider as an enum so the database, Prisma types and API contracts
-- agree on the closed set of providers (docs/tech-debt/response-contracts.md, step 3).
--
-- Prisma does not wrap PostgreSQL migrations in a transaction, so this one does:
-- if any row holds an unknown provider, the check below raises, nothing changes,
-- and after fixing the rows you run `prisma migrate resolve --rolled-back
-- 20261030120000_provider_enum` and deploy again.
BEGIN;

DO $$
DECLARE
  bad text;
BEGIN
  SELECT string_agg(DISTINCT format('%s=%L', t, p), ', ') INTO bad
  FROM (
    SELECT 'ExternalConnection' AS t, "provider" AS p FROM "ExternalConnection"
    UNION ALL
    SELECT 'SyncResource' AS t, "provider" AS p FROM "SyncResource"
    UNION ALL
    SELECT 'SyncJob' AS t, "provider" AS p FROM "SyncJob"
    UNION ALL
    SELECT 'BulkSyncOperation' AS t, "provider" AS p FROM "BulkSyncOperation"
    UNION ALL
    SELECT 'MappingSet' AS t, "provider" AS p FROM "MappingSet"
    UNION ALL
    SELECT 'IntegrationLog' AS t, "provider" AS p FROM "IntegrationLog"
    UNION ALL
    SELECT 'SyncTargetConfig' AS t, "provider" AS p FROM "SyncTargetConfig"
    UNION ALL
    SELECT 'CollectionRuleSetTemplate' AS t, "provider" AS p FROM "CollectionRuleSetTemplate"
    UNION ALL
    SELECT 'CollectionRuleOverride' AS t, "provider" AS p FROM "CollectionRuleOverride"
  ) AS rows
  WHERE p IS NOT NULL AND p NOT IN ('shopify', 'woocommerce');
  IF bad IS NOT NULL THEN
    RAISE EXCEPTION 'Unknown provider values (table=value): %', bad;
  END IF;
END $$;

CREATE TYPE "Provider" AS ENUM ('shopify', 'woocommerce');

ALTER TABLE "ExternalConnection" ALTER COLUMN "provider" TYPE "Provider" USING "provider"::"Provider";
ALTER TABLE "SyncResource" ALTER COLUMN "provider" TYPE "Provider" USING "provider"::"Provider";
ALTER TABLE "SyncJob" ALTER COLUMN "provider" TYPE "Provider" USING "provider"::"Provider";
ALTER TABLE "BulkSyncOperation" ALTER COLUMN "provider" TYPE "Provider" USING "provider"::"Provider";
ALTER TABLE "MappingSet" ALTER COLUMN "provider" TYPE "Provider" USING "provider"::"Provider";
ALTER TABLE "IntegrationLog" ALTER COLUMN "provider" TYPE "Provider" USING "provider"::"Provider";
ALTER TABLE "SyncTargetConfig" ALTER COLUMN "provider" TYPE "Provider" USING "provider"::"Provider";
ALTER TABLE "CollectionRuleSetTemplate" ALTER COLUMN "provider" TYPE "Provider" USING "provider"::"Provider";
ALTER TABLE "CollectionRuleOverride" ALTER COLUMN "provider" TYPE "Provider" USING "provider"::"Provider";

COMMIT;
