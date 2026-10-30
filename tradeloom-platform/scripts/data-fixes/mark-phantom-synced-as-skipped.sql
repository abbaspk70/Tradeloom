-- Reclassify sync records marked 'synced' that never got a provider id
-- Before the 'skipped' status, a sync that created nothing in the provider (a
-- collection without a collection rule template, or a target type the adapter
-- does not implement) was still saved as syncStatus 'synced' with externalId
-- NULL. Such rows appear on the Synced Collections screen as collections that do
-- not exist in Shopify. New syncs save them as 'skipped'; this moves the old ones.
--
-- Run the SELECT first, then the transaction. The next sync of each resource
-- re-evaluates it (e.g. once a rule template exists it is created and 'synced').

SELECT "tenantId", provider, "resourceType", "targetType", count(*)
FROM "SyncResource"
WHERE "syncStatus" = 'synced' AND "externalId" IS NULL
GROUP BY 1, 2, 3, 4;

BEGIN;

UPDATE "SyncResource"
SET "syncStatus" = 'skipped',
    "updatedAt" = now()
WHERE "syncStatus" = 'synced' AND "externalId" IS NULL;

COMMIT;
