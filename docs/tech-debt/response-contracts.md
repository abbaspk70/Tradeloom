# Response contracts and runtime parsing

**Status:** Done (2026-10-29; step 3 2026-10-30 and 2026-11-01) — every frontend call parses its response strictly, and closed sets are database enums · **Effort:** M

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
| Auth | `auth.responses.ts` (the user response rejects a `password` key) | `lib/api/auth.ts` | 2026-10-29, 8 endpoint calls, 0 mismatches (reset-password not run: needs a token from the logs) |

Pattern: `<domain>.responses.ts` in `packages/contracts/src` composes `XResponseSchema`
from the generated records (JSON columns narrowed with `jsonObject()`, relations an
endpoint only sometimes includes are optional). The frontend calls
`fetchParsed(Contracts.XResponseSchema, endpoint, options)` (`lib/api/client.ts`), which
`safeParse`s outside production, logs a `console.warn` on mismatch and returns the raw
response; `src/types` aliases the inferred types (`type Entity = Contracts.EntityResponse`).
Hand-written duplicate enums go too (`AttributeDataType` is now derived from
`AttributeDataTypeValues`).

## Outcome (2026-10-29)

- **Screen pass:** a headless Chrome walk of every dashboard screen and tab (20 views,
  105 API responses) against a seeded throwaway stack, first warn-only, then strict:
  zero contract mismatches. A canary that renamed a column in one response produced
  the warning on all three screens that load it, so the check is live. The only API
  errors were the Shopify calls that need a real store (sales channels, menu).
- **Strict parsing:** `fetchParsed` parses in every environment, returns the parsed
  value (undeclared fields dropped) and throws `ResponseContractError` on a mismatch;
  pages show its message in their error banner. Cost measured at the 1000-row cap:
  4.4 ms for 1000 entities with variants, 2.3 ms for a 1000-node tree.
- **Old backend DTOs:** the hand-written `*ResponseDto` / `*TreeNodeDto` interfaces in
  `*.contracts.ts` are gone; the two services that used them type their in-process
  trees with Prisma model types.
- **Step 3, provider (done 2026-10-30):** `provider` is the Prisma enum `Provider`
  on all nine tables (migration `20261030120000_provider_enum`, one transaction with a
  check that names any unknown value). Every create schema uses `ProviderSchema`, and
  integration-service types provider as `Provider` end to end. This surfaced two writes
  that would have broken the Logs tab: dead-letter jobs logged provider `'system'` and
  clearing sync records for every provider logged `'all'`; both now log `null`.
- **Step 3, statuses (done 2026-11-01):** `SyncStatus`, `SyncStage`, `SyncJobStatus`,
  `BulkSyncStage`, `BulkStageStatus`, `LogLevel` and `MatchPolicy` are Prisma enums on
  ten columns (migration `20261101120000_status_enums`, same recipe: one transaction, a
  check naming any unknown value). Tested on a copy of the dev data first (3,477 sync
  records, 52,631 logs, no drift), then applied to dev. The contract lists
  (`PROVIDERS`, `SYNC_RESOURCE_STATUSES`, `SYNC_JOB_STATUSES`, `LOG_LEVELS`,
  `MatchPolicySchema`) are now the generated `*Values`, so `schema.prisma` is the one
  list. Typing the writes surfaced one invalid value: `SyncEngineService` marked a
  failed resource `'error'`, which no screen knows; it wrote `'failed'` until the unreachable service was removed (2026-11-01).

## Risks

- Parsing every response costs CPU on large lists; measure on the biggest screens
  (entities, nodes — up to the 1000-row cap).
- Turning `parse` on too early breaks screens on harmless extra/missing fields; the
  warn-only phase exists to catch those.

## Verification

Run every dashboard screen against a seeded stack in warn-only mode; zero warnings
before switching to strict parsing.
