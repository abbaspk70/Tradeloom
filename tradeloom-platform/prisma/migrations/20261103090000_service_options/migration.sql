-- Service options: a service type's part types move from ServiceTemplate.variantSchema
-- (JSON) into rows; every type gets at least one option and every service points to
-- one (docs/design/service-model.md). The old columns are dropped by the next migration.

CREATE TABLE "ServiceOption" (
    "id" TEXT NOT NULL,
    "key" TEXT,
    "label" TEXT,
    "position" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "warrantyMonths" INTEGER,
    "durationMinutes" INTEGER,
    "description" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "serviceTemplateId" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,

    CONSTRAINT "ServiceOption_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ServiceOption_tenantId_idx" ON "ServiceOption"("tenantId");
CREATE INDEX "ServiceOption_serviceTemplateId_idx" ON "ServiceOption"("serviceTemplateId");
CREATE UNIQUE INDEX "ServiceOption_serviceTemplateId_key_key" ON "ServiceOption"("serviceTemplateId", "key");

ALTER TABLE "ServiceOption" ADD CONSTRAINT "ServiceOption_serviceTemplateId_fkey" FOREIGN KEY ("serviceTemplateId") REFERENCES "ServiceTemplate"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ServiceOption" ADD CONSTRAINT "ServiceOption_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ServiceTemplate" ADD COLUMN "optionsLabel" TEXT;
ALTER TABLE "Service" ADD COLUMN "serviceOptionId" TEXT;

-- The options of templates with variants; options come as an array or (older data) an
-- object keyed by option key, with `label` or `Label`
WITH source AS (
    SELECT t."id" AS "templateId", t."tenantId", o.value AS opt, o.key AS "objectKey"
    FROM "ServiceTemplate" t,
         LATERAL (
             SELECT NULL::text AS key, value FROM jsonb_array_elements(
                 CASE WHEN jsonb_typeof(t."variantSchema"->'options') = 'array'
                      THEN t."variantSchema"->'options' ELSE '[]'::jsonb END)
             UNION ALL
             SELECT key, value FROM jsonb_each(
                 CASE WHEN jsonb_typeof(t."variantSchema"->'options') = 'object'
                      THEN t."variantSchema"->'options' ELSE '{}'::jsonb END)
         ) o
    WHERE t."hasVariants"
)
INSERT INTO "ServiceOption" ("id", "key", "label", "position", "isActive", "warrantyMonths", "durationMinutes", "description", "updatedAt", "serviceTemplateId", "tenantId")
SELECT gen_random_uuid()::text,
       COALESCE(opt->>'key', "objectKey"),
       COALESCE(NULLIF(opt->>'label', ''), NULLIF(opt->>'Label', ''), COALESCE(opt->>'key', "objectKey")),
       COALESCE((opt->>'position')::numeric::int, 0),
       COALESCE((opt->>'active')::boolean, true),
       (opt->>'warrantyMonths')::int,
       (opt->>'durationMinutes')::int,
       NULLIF(opt->>'description', ''),
       CURRENT_TIMESTAMP,
       "templateId",
       "tenantId"
FROM source;

UPDATE "ServiceTemplate"
SET "optionsLabel" = NULLIF("variantSchema"->>'label', '')
WHERE "hasVariants" AND EXISTS (SELECT 1 FROM "ServiceOption" o WHERE o."serviceTemplateId" = "ServiceTemplate"."id");

-- Every other template: one unnamed option
INSERT INTO "ServiceOption" ("id", "updatedAt", "serviceTemplateId", "tenantId")
SELECT gen_random_uuid()::text, CURRENT_TIMESTAMP, t."id", t."tenantId"
FROM "ServiceTemplate" t
WHERE NOT EXISTS (SELECT 1 FROM "ServiceOption" o WHERE o."serviceTemplateId" = t."id");

-- Services: their option by key, else their template's unnamed option
UPDATE "Service" s
SET "serviceOptionId" = o."id"
FROM "ServiceOption" o
WHERE o."serviceTemplateId" = s."serviceTemplateId"
  AND ((s."variantKey" IS NOT NULL AND o."key" = s."variantKey")
       OR (s."variantKey" IS NULL AND o."key" IS NULL));

-- A service whose key matches no option (or with no key on a template with named
-- options) would lose its part type silently: stop and list them instead
DO $$
DECLARE orphans text;
BEGIN
    SELECT string_agg(s."id" || ' (' || COALESCE(s."variantKey", 'no key') || ')', ', ')
    INTO orphans
    FROM "Service" s WHERE s."serviceOptionId" IS NULL;
    IF orphans IS NOT NULL THEN
        RAISE EXCEPTION 'Services without a matching option: %', orphans;
    END IF;
END $$;

ALTER TABLE "Service" ALTER COLUMN "serviceOptionId" SET NOT NULL;
CREATE INDEX "Service_serviceOptionId_idx" ON "Service"("serviceOptionId");
ALTER TABLE "Service" ADD CONSTRAINT "Service_serviceOptionId_fkey" FOREIGN KEY ("serviceOptionId") REFERENCES "ServiceOption"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- One service per entity, type, option and entity variant (no variant = all variants)
DO $$
DECLARE duplicates text;
BEGIN
    SELECT string_agg(ids, '; ')
    INTO duplicates
    FROM (
        SELECT string_agg("id", ', ') AS ids
        FROM "Service"
        GROUP BY "tenantId", "entityId", "serviceTemplateId", "serviceOptionId", "entityVariantId"
        HAVING count(*) > 1
    ) d;
    IF duplicates IS NOT NULL THEN
        RAISE EXCEPTION 'Duplicate services (same entity, type, option and entity variant): %', duplicates;
    END IF;
END $$;

CREATE UNIQUE INDEX "Service_combination_key" ON "Service"("tenantId", "entityId", "serviceTemplateId", "serviceOptionId", "entityVariantId");
CREATE UNIQUE INDEX "Service_combination_no_variant_key" ON "Service"("tenantId", "entityId", "serviceTemplateId", "serviceOptionId") WHERE ("entityVariantId" IS NULL);
