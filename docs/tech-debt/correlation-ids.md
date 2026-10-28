# Correlation ids and structured logs

**Status:** Planned · **Effort:** M

## Problem

A request that fails in a service cannot be traced back to the HTTP request that caused
it: the gateway does not assign request ids, TCP payloads carry none, and the ~215
`this.logger.*` calls log free-form strings. Sync jobs (BullMQ) lose the link entirely.

## Approach

1. Gateway middleware assigns `x-correlation-id` (accept an incoming one, else UUID v4),
   returns it in the response header and stores it in `AsyncLocalStorage`.
2. A thin wrapper around `ClientProxy.send` (or the typed `sendTyped`, see
   [typed-tcp-contracts](typed-tcp-contracts.md)) adds `{ correlationId }` to every payload.
3. Services read it in an interceptor and put it in their own `AsyncLocalStorage`;
   a custom `LoggerService` prefixes every line with it.
4. `EventBusService` copies it into job data; `SyncProcessorService` restores it per job.
5. Move hot paths (sync processor, relationship builder) to structured objects:
   `logger.log({ event: 'sync_completed', tenantId, resourceType, resourceId, durationMs })`.

## Risks

- Payload change touches every TCP call; do it together with typed contracts to avoid
  editing 199 call sites twice.
- `AsyncLocalStorage` context can be lost across some library callbacks (BullMQ
  workers); restore explicitly from job data.

## Verification

One request id visible in gateway, service and processor logs for a manual sync in the
compose stack.
