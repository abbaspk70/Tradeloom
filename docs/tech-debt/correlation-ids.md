# Correlation ids and structured logs

**Status:** Done (2026-10-29) · **Effort:** M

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

## Outcome (2026-10-29)

- `libs/shared/src/correlation/`: `AsyncLocalStorage` context, `CorrelationInterceptor`
  (restores the id around every `@MessagePattern` handler and strips it from the
  payload), `CorrelationLogger` (`[cid:...]` prefix; `correlationId` field with
  `LOG_FORMAT=json`; logged objects stay on one line in text mode).
- Gateway: Express middleware registered first (guards already call auth-service), so
  the id exists before `JwtAuthGuard`; incoming ids must match `[A-Za-z0-9._-]{8,64}`
  (they reach log lines) or are replaced; returned and CORS-exposed as
  `x-correlation-id`.
- TCP: `message$` (and so `sendMessage`) adds the id; no call site changed — the
  typed-contracts work had already funnelled all 199 calls through it.
- Queues: `EventBusService` and `ImageQueueService` add it to job data; sync and image
  workers (including their `completed`/`failed` handlers) restore it with
  `runInJobContext`. Dead-letter and two-stage follow-up jobs inherit it from the data.
- Structured events in the sync processor: `sync_started`, `sync_completed`
  (`durationMs`), `sync_failed`, `mapping_sync_failed`; the three per-type job methods
  became one `processSyncJob`.
- Frontend: `ApiError.correlationId`; 5xx messages end in `(ref <id>)`.
- Verified on the compose stack: one id from the response header found in
  entity-service (event publish) and in the integration-service processor (BullMQ
  job); an import with an image traced through entity-service → image-service queue →
  worker retries; a Shopify 5xx traced into `RpcExceptionsFilter`; with
  `LOG_FORMAT=json` all integration-service lines for a request parse as JSON with
  `correlationId`.
- Not done: other log sites stay sentences; convert them to events when touching them.

