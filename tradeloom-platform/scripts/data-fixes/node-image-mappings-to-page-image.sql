-- Move node image mappings from `entity.image` to `image` (images step 3, 2026-11-20)
-- A node's `image` is now its own image, else its entity's (SourceDataService), so a
-- page with its own image shows it in the store. While no node has its own image the
-- value sent is the same: check with the SELECT below (own_images must be 0 for an
-- unchanged store; otherwise those pages switch to their own image on their next sync).
-- See docs/design/images.md, step 3.
--
-- Run the SELECTs first, then the transaction.

SELECT ms."tenantId", ms."targetType", ms."targetSubtype", fm."externalField", fm.transformer
FROM "FieldMapping" fm
JOIN "MappingSet" ms ON ms.id = fm."mappingSetId"
WHERE ms."resourceType" = 'node'
  AND fm."internalField" = 'entity.image';

SELECT count(*) AS own_images
FROM "Node"
WHERE image IS NOT NULL AND image <> '';

BEGIN;

UPDATE "FieldMapping" fm
SET "internalField" = 'image', "updatedAt" = now()
FROM "MappingSet" ms
WHERE ms.id = fm."mappingSetId"
  AND ms."resourceType" = 'node'
  AND fm."internalField" = 'entity.image';

COMMIT;
