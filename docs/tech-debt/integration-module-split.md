# Integration-service module split

**Status:** In progress · **Effort:** M

## Problem

`integration-service` was one `IntegrationModule` with 16 controllers and 24 providers.
Every provider could inject every other one, so nothing showed which parts of the sync
pipeline depend on which, and the 5-imports-per-module smell from the project rules
could not even be measured.

## Approach

One NestJS module per feature folder, wired as a DAG (no `forwardRef`). The DI graph
had no cycles, so each module imports only what its providers inject:

```
SyncResourcesModule ◄── ProvidersModule ◄── ConnectionsModule
       ▲                  ▲   ▲   ▲
       │                  │   │   └── MappingsModule ◄──┐
       │                  │   └────── ShopifyModule     │
       │                  │                             │
LogsModule ◄──────────────┼──────── SyncEngineModule ───┤ (also CollectionRulesModule)
       ▲                  │              ▲
       └──────────── ManualSyncModule ───┘
SyncJobsModule, CollectionRulesModule: no feature imports
```

- `SyncEngineModule` owns the whole sync pipeline: processor, relationship builder,
  field-mapping filter, two-stage orchestrator, sync-engine service, queue monitor.
  The orchestrator needs the relationship builder and the processor needs the
  orchestrator, so splitting them into separate modules would create a module cycle.
- `PrismaModule` and `EventBusModule` are `@Global` and imported once by the root module.
- Each module exports only the providers other modules inject.

## Verification

- `nest build integration-service`, tsc, unit tests.
- Service boots and resolves every provider (DI errors surface at startup).
- Compose stack e2e suites (manual sync, queue monitor, mappings, connections).
