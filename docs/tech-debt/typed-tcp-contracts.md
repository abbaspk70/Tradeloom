# Typed TCP message contracts

**Status:** Planned · **Effort:** L

## Problem

Gateway → service calls are `firstValueFrom(client.send(MESSAGE_PATTERNS.X, payload))`.
`ClientProxy.send` returns `Observable<any>`, so:

- the payload is not checked against what the service handler expects
  (a renamed field compiles and fails at runtime);
- every result is `any`, which is where most backend lint debt comes from
  (gateway: 102 `no-unsafe-return`, 21 `no-unsafe-assignment`, 16 `no-unsafe-member-access`);
- nothing ties a `MESSAGE_PATTERNS` entry to its handler.

Scale: 212 message patterns, 210 `@MessagePattern` handlers, 199 `client.send` calls.

## Approach

A typed message map in `@app/shared`, one entry per pattern:

```ts
export interface MessageMap {
  [MESSAGE_PATTERNS.ENTITY_FIND_ONE]: { payload: { tenantId: string; id: string }; result: Entity };
  // ...
}
export function sendTyped<P extends keyof MessageMap>(
  client: ClientProxy, pattern: P, payload: MessageMap[P]['payload'],
): Promise<MessageMap[P]['result']> {
  return firstValueFrom(client.send(pattern, payload));
}
```

Service handlers declare `@Payload() data: MessageMap[typeof PATTERN]['payload']` and
return `Promise<MessageMap[...]['result']>`, so both ends are checked against one entry.

## Steps

1. Add `MessageMap` + `sendTyped` (no behaviour change).
2. Migrate one service at a time (tenant → auth → entity → node → service → image →
   integration): add map entries, type its handlers, switch gateway calls to `sendTyped`.
3. When done, add a lint rule (or type test) that every `MESSAGE_PATTERNS` key has a map entry.

## Risks

- Large but mechanical; each service is an independent PR.
- Result types for endpoints returning Prisma includes need `Prisma.XGetPayload<…>`
  types exported from the service (same pattern as `nodeEventInclude`).

## Verification

tsc + lint counts per migrated service; compose e2e suites.
