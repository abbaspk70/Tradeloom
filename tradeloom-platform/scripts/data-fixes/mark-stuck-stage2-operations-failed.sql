-- Mark bulk sync operations stuck in Stage 2 as failed
-- Before 6de9e9d, a Stage 2 failure did not record itself: the catch handler
-- called prisma.bulkSyncOperation.update() without awaiting it, so the query never
-- ran and the operation stayed in stage2_relationships / in_progress forever. A
-- service restart during Stage 2 leaves the same state. This marks such operations
-- failed, exactly as the fixed code does (stage2Status 'failed' + completedAt).
--
-- "Stuck" means no change for a day; a healthy Stage 2 finishes in minutes. Run the
-- SELECT first, then the transaction. Their resources keep syncStage
-- 'relationships_pending'; retry them from the Shopify connection page (retry pending relationships).

SELECT id, "tenantId", provider, "resourceType", "totalResources",
       "stage2Completed", "createdAt", "updatedAt"
FROM "BulkSyncOperation"
WHERE "currentStage" = 'stage2_relationships'
  AND "stage2Status" = 'in_progress'
  AND "updatedAt" < now() - interval '1 day';

BEGIN;

UPDATE "BulkSyncOperation"
SET "stage2Status" = 'failed',
    "completedAt" = now(),
    "updatedAt" = now()
WHERE "currentStage" = 'stage2_relationships'
  AND "stage2Status" = 'in_progress'
  AND "updatedAt" < now() - interval '1 day';

COMMIT;
