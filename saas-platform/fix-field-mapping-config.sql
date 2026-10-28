-- Fix Field Mapping Config for shopify_reference_gid transformer
-- This updates all FieldMapping records with shopify_reference_gid transformer
-- to include the required resourceType and targetType configuration

-- Update FieldMappings with shopify_reference_gid that have null or empty config
-- Set config based on the MappingSet's resourceType and targetType

UPDATE "FieldMapping" fm
SET config = jsonb_build_object(
  'resourceType',
  CASE
    -- If the field references nodes, use 'node' as resourceType
    WHEN fm."internalField" LIKE '%nodes%' THEN 'node'
    -- Otherwise use the MappingSet's resourceType
    ELSE ms."resourceType"
  END,
  'targetType', ms."targetType"
)
FROM "MappingSet" ms
WHERE fm."mappingSetId" = ms.id
  AND fm.transformer = 'shopify_reference_gid'
  AND (fm.config IS NULL OR fm.config::text = '{}' OR fm.config::text = 'null');

-- Show the updated records
SELECT
  fm."internalField",
  fm."externalField",
  fm.transformer,
  fm.config,
  ms."resourceType",
  ms."targetType"
FROM "FieldMapping" fm
JOIN "MappingSet" ms ON fm."mappingSetId" = ms.id
WHERE fm.transformer = 'shopify_reference_gid';
