# Response contracts and runtime parsing

**Status:** In progress — every domain except auth done (warn-only) · **Effort:** M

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

## Progress

| Domain | Response schemas | Frontend parses (warn-only) | Checked against a live stack |
|---|---|---|---|
| Entities, types, variants, attributes, attribute values | `entity.responses.ts` | `lib/api/entities.ts` | 2026-10-29, 48 endpoint calls, 0 mismatches |
| Nodes, node types, node groups | `node.responses.ts` | `lib/api/nodes.ts` | 2026-10-29, 30 endpoint calls, 0 mismatches |
| Services, service templates | `service.responses.ts` | `lib/api/services.ts` | 2026-10-29, 21 endpoint calls, 0 mismatches |
| Integration resources (connections, mapping sets, field mappings, sync target configs, sync resources, sync jobs, logs, collection rules) | `integration.responses.ts` | `lib/api/{connections,mappings,sync,collection-rules}.ts` | 2026-10-29, 58 endpoint calls, 0 mismatches; dev database values checked against the narrowed enums and rule shapes |
| Integration computed responses (provider metadata, resource types, queues, manual sync/unsync, Shopify) | `integration-operations.responses.ts`; the backend's return types are the inferred types, so drift also fails the backend build | `lib/api/{connections,sync,shopify}.ts` | 2026-10-29, 60 endpoint calls, 0 mismatches. Not checked live (need a real store): Shopify sales channels, publish/unpublish/bulk-publish, publication status, get menu, menu sync — covered by the compile-time link only |
| Auth | — | — | — |

Pattern: `<domain>.responses.ts` in `packages/contracts/src` composes `XResponseSchema`
from the generated records (JSON columns narrowed with `jsonObject()`, relations an
endpoint only sometimes includes are optional). The frontend calls
`fetchParsed(Contracts.XResponseSchema, endpoint, options)` (`lib/api/client.ts`), which
`safeParse`s outside production, logs a `console.warn` on mismatch and returns the raw
response; `src/types` aliases the inferred types (`type Entity = Contracts.EntityResponse`).
Hand-written duplicate enums go too (`AttributeDataType` is now derived from
`AttributeDataTypeValues`).

## Risks

- Parsing every response costs CPU on large lists; measure on the biggest screens
  (entities, nodes — up to the 1000-row cap).
- Turning `parse` on too early breaks screens on harmless extra/missing fields; the
  warn-only phase exists to catch those.

## Verification

Run every dashboard screen against a seeded stack in warn-only mode; zero warnings
before switching to strict parsing.
