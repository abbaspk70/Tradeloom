-- Remove records of node -> collection syncs that never created a collection
-- A collection is only made for a node type with a collection rule template (product
-- nodes on phoneneed.se). Before 2026-10-31 every other node (navigation, service)
-- still went through the collection mapping set and left a SyncResource row with no
-- externalId, shown as 'synced' (or 'skipped' after mark-phantom-synced-as-skipped.sql).
-- New syncs no longer attempt or record them. Database only: nothing exists in Shopify.
--
-- Kept: rows with a Shopify id, rows with a collection rule override, and 'failed'
-- rows (their error message is the record of a real attempt).
--
-- Run the SELECT first, then the transaction.

SELECT sr."tenantId", nt.key AS node_type, sr."syncStatus", count(*)
FROM "SyncResource" sr
LEFT JOIN "Node" n ON n.id = sr."resourceId" AND n."tenantId" = sr."tenantId"
LEFT JOIN "NodeType" nt ON nt.id = n."nodeTypeId"
WHERE sr."resourceType" = 'node'
  AND sr."targetType" = 'collection'
  AND sr."externalId" IS NULL
  AND sr."syncStatus" IN ('synced', 'skipped')
  AND NOT EXISTS (
    SELECT 1 FROM "CollectionRuleOverride" o WHERE o."syncResourceId" = sr.id
  )
GROUP BY 1, 2, 3;

BEGIN;

DELETE FROM "SyncResource" sr
WHERE sr."resourceType" = 'node'
  AND sr."targetType" = 'collection'
  AND sr."externalId" IS NULL
  AND sr."syncStatus" IN ('synced', 'skipped')
  AND NOT EXISTS (
    SELECT 1 FROM "CollectionRuleOverride" o WHERE o."syncResourceId" = sr.id
  );

COMMIT;
