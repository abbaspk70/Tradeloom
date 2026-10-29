# Response contracts and runtime parsing

**Status:** Planned · **Effort:** M

## Problem

`@tradeloom/contracts` generates one wire-format record per Prisma model
(`records.generated.ts`), and the frontend's model types extend them. Still by hand:

- relation shapes per endpoint (`Entity.variants`, `MappingSet.fieldMappings`,
  `EntityAttributeValue.attribute`, tree nodes' `children`, ...);
- narrowed unions layered on string columns (`IntegrationProvider`, `FieldTransformer`).

And responses are never validated at runtime, so a backend change that alters a shape
fails silently in the UI (the sync-jobs table rendered blanks for this reason).

## Approach

1. Per-endpoint response schemas in `@tradeloom/contracts`, composed from records:
   `EntityWithVariantsSchema = EntityRecordSchema.extend({ variants: z.array(EntityVariantRecordSchema) })`.
2. Frontend API functions parse: `fetchApi(...).then((r) => EntityListSchema.parse(r))`
   (pim-project's "Layer 2"). Start with `safeParse` + console warning in development
   only, switch to `parse` once clean.
3. Optionally narrow string columns in schema.prisma to enums where the domain is closed
   (provider, transformer, statuses) so the generator emits the union directly.

## Risks

- Parsing every response costs CPU on large lists; measure on the biggest screens
  (entities, nodes — up to the 1000-row cap).
- Turning `parse` on too early breaks screens on harmless extra/missing fields; the
  warn-only phase exists to catch those.

## Verification

Run every dashboard screen against a seeded stack in warn-only mode; zero warnings
before switching to strict parsing.
