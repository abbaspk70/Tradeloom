-- The service type's icon becomes a column and isPrimary a custom field
-- (docs/design/service-model.md → Service type display fields). Additive: `ui` and
-- `isPrimary` stay until a later migration drops them.

ALTER TABLE "ServiceTemplate" ADD COLUMN "iconUrl" TEXT;

UPDATE "ServiceTemplate"
SET "iconUrl" = NULLIF(btrim("ui"->>'icon'), '')
WHERE jsonb_typeof("ui") = 'object';

-- A tenant that already has another field with the key cannot take the values: stop
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM "CustomField" cf
    WHERE cf."key" = 'is_primary'
      AND (cf."appliesTo" <> 'serviceTemplate' OR cf."type" <> 'boolean')
      AND cf."tenantId" IN (SELECT "tenantId" FROM "ServiceTemplate" WHERE "isPrimary")
  ) THEN
    RAISE EXCEPTION 'A custom field "is_primary" that is not a yes/no field on service types exists; rename it, then run the migration again';
  END IF;
END $$;

-- The definition, for tenants with a primary type (last in their list: positions are shown descending)
INSERT INTO "CustomField" ("id", "key", "label", "appliesTo", "type", "position", "updatedAt", "tenantId")
SELECT gen_random_uuid()::text, 'is_primary', 'Primary', 'serviceTemplate', 'boolean',
       COALESCE((SELECT min(c."position") - 1 FROM "CustomField" c WHERE c."tenantId" = t."tenantId"), 0),
       CURRENT_TIMESTAMP, t."tenantId"
FROM (SELECT DISTINCT "tenantId" FROM "ServiceTemplate" WHERE "isPrimary") t
ON CONFLICT ("tenantId", "key") DO NOTHING;

-- Only true values: an unset yes/no field reads as no
UPDATE "ServiceTemplate"
SET "customFields" = "customFields" || '{"is_primary": true}'::jsonb
WHERE "isPrimary" AND jsonb_typeof("customFields") = 'object';
