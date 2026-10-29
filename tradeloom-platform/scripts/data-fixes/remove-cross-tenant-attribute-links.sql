-- Remove EntityAttributeValue links to another tenant's AttributeValue
-- Before the fix, add/set entity attributes did not check that the client-supplied
-- attributeValueId belonged to the caller's tenant, so such a link exposed the other
-- tenant's value label and attribute name on every read of the entity.

-- 1. Inspect: links whose attribute value belongs to another tenant
SELECT eav.id, eav."tenantId" AS link_tenant, av."tenantId" AS value_tenant,
       eav."entityId", eav."createdAt"
FROM "EntityAttributeValue" eav
JOIN "AttributeValue" av ON av.id = eav."attributeValueId"
WHERE av."tenantId" <> eav."tenantId";

-- 2. Remove them (run only after reviewing step 1)
DELETE FROM "EntityAttributeValue" eav
USING "AttributeValue" av
WHERE av.id = eav."attributeValueId"
  AND av."tenantId" <> eav."tenantId";
