-- Store statuses, stages, log level and match policy as enums, so the database,
-- Prisma types and API contracts agree on each closed set (as for Provider in
-- 20261030120000_provider_enum; docs/tech-debt/response-contracts.md, step 3).
--
-- Prisma does not wrap PostgreSQL migrations in a transaction, so this one does:
-- if any row holds an unknown value, the check below raises, nothing changes, and
-- after fixing the rows you run `prisma migrate resolve --rolled-back
-- 20261101120000_status_enums` and deploy again.
BEGIN;

DO $$
DECLARE
  bad text;
BEGIN
  SELECT string_agg(DISTINCT format('%s=%L', col, val), ', ') INTO bad
  FROM (
    SELECT 'SyncResource.syncStatus' AS col, "syncStatus" AS val FROM "SyncResource"
      WHERE "syncStatus" NOT IN ('pending', 'syncing', 'synced', 'failed', 'unsyncing', 'deleted', 'skipped', 'delete_failed')
    UNION ALL
    SELECT 'SyncResource.syncStage', "syncStage" FROM "SyncResource"
      WHERE "syncStage" NOT IN ('created', 'relationships_pending', 'complete')
    UNION ALL
    SELECT 'SyncJob.status', "status" FROM "SyncJob"
      WHERE "status" NOT IN ('pending', 'processing', 'completed', 'failed')
    UNION ALL
    SELECT 'BulkSyncOperation.currentStage', "currentStage" FROM "BulkSyncOperation"
      WHERE "currentStage" NOT IN ('stage1_creation', 'stage2_relationships', 'complete')
    UNION ALL
    SELECT 'BulkSyncOperation.stage1Status', "stage1Status" FROM "BulkSyncOperation"
      WHERE "stage1Status" NOT IN ('in_progress', 'completed', 'failed')
    UNION ALL
    SELECT 'BulkSyncOperation.stage2Status', "stage2Status" FROM "BulkSyncOperation"
      WHERE "stage2Status" NOT IN ('in_progress', 'completed', 'failed')
    UNION ALL
    SELECT 'IntegrationLog.level', "level" FROM "IntegrationLog"
      WHERE "level" NOT IN ('info', 'warning', 'error')
    UNION ALL
    SELECT 'CollectionRuleSetTemplate.matchPolicy', "matchPolicy" FROM "CollectionRuleSetTemplate"
      WHERE "matchPolicy" NOT IN ('all', 'any')
    UNION ALL
    SELECT 'CollectionRuleOverride.matchPolicy', "matchPolicy" FROM "CollectionRuleOverride"
      WHERE "matchPolicy" NOT IN ('all', 'any')
  ) AS rows;
  IF bad IS NOT NULL THEN
    RAISE EXCEPTION 'Unknown values (column=value): %', bad;
  END IF;
END $$;

CREATE TYPE "SyncStatus" AS ENUM ('pending', 'syncing', 'synced', 'failed', 'unsyncing', 'deleted', 'skipped', 'delete_failed');
CREATE TYPE "SyncStage" AS ENUM ('created', 'relationships_pending', 'complete');
CREATE TYPE "SyncJobStatus" AS ENUM ('pending', 'processing', 'completed', 'failed');
CREATE TYPE "BulkSyncStage" AS ENUM ('stage1_creation', 'stage2_relationships', 'complete');
CREATE TYPE "BulkStageStatus" AS ENUM ('in_progress', 'completed', 'failed');
CREATE TYPE "LogLevel" AS ENUM ('info', 'warning', 'error');
CREATE TYPE "MatchPolicy" AS ENUM ('all', 'any');

ALTER TABLE "SyncResource" ALTER COLUMN "syncStatus" TYPE "SyncStatus" USING "syncStatus"::"SyncStatus";
ALTER TABLE "SyncResource" ALTER COLUMN "syncStage" TYPE "SyncStage" USING "syncStage"::"SyncStage";
ALTER TABLE "SyncJob" ALTER COLUMN "status" TYPE "SyncJobStatus" USING "status"::"SyncJobStatus";
ALTER TABLE "BulkSyncOperation" ALTER COLUMN "currentStage" TYPE "BulkSyncStage" USING "currentStage"::"BulkSyncStage";
ALTER TABLE "BulkSyncOperation" ALTER COLUMN "stage1Status" TYPE "BulkStageStatus" USING "stage1Status"::"BulkStageStatus";
ALTER TABLE "BulkSyncOperation" ALTER COLUMN "stage2Status" TYPE "BulkStageStatus" USING "stage2Status"::"BulkStageStatus";
ALTER TABLE "IntegrationLog" ALTER COLUMN "level" TYPE "LogLevel" USING "level"::"LogLevel";
ALTER TABLE "CollectionRuleSetTemplate" ALTER COLUMN "matchPolicy" TYPE "MatchPolicy" USING "matchPolicy"::"MatchPolicy";
ALTER TABLE "CollectionRuleOverride" ALTER COLUMN "matchPolicy" TYPE "MatchPolicy" USING "matchPolicy"::"MatchPolicy";

COMMIT;
