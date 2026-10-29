-- Find services linked to another tenant's template, entity or entity variant
-- Before the fix, service create/update connected the client-supplied
-- serviceTemplateId, entityId and entityVariantId without a tenant check, so such a
-- service returned the other tenant's data and synced it to the caller's store.
--
-- Inspect only. Delete or re-link affected services through the API
-- (DELETE /api/services/:id or PUT with the caller's own ids), not with SQL: the
-- API publishes the sync event that removes or updates the product in the store.

SELECT s.id, s."tenantId" AS service_tenant, s.name,
       st."tenantId" AS template_tenant,
       e."tenantId"  AS entity_tenant,
       ev."tenantId" AS variant_tenant
FROM "Service" s
LEFT JOIN "ServiceTemplate" st ON st.id = s."serviceTemplateId"
LEFT JOIN "Entity" e ON e.id = s."entityId"
LEFT JOIN "EntityVariant" ev ON ev.id = s."entityVariantId"
WHERE st."tenantId" <> s."tenantId"
   OR e."tenantId" <> s."tenantId"
   OR ev."tenantId" <> s."tenantId";
