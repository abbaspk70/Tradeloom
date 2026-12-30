-- One mapping set per tenant, provider, record kind and target when it has no subtype:
-- the existing unique index counts NULL subtypes as distinct (checked 2026-12-30: no
-- duplicates on the server or the development copy)
CREATE UNIQUE INDEX "MappingSet_no_subtype_key" ON "MappingSet"("tenantId", "provider", "resourceType", "targetType") WHERE ("targetSubtype" IS NULL);
