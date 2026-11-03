# Typed TCP message contracts

**Status:** Done (2026-10-29) · **Effort:** L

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
  types exported from the service (same pattern as `nodeResponseInclude`).

## Verification

tsc + lint counts per migrated service; compose e2e suites.

## Outcome (2026-10-29)

Done in one change rather than per service, because the map could be generated:
every handler already declared its payload type inline, so a codemod (TypeScript
compiler API) collected the 209 payload types into `MessagePayloads`
(`libs/shared/src/messages/message-payloads.ts`), rewrote each handler to
`MessagePayload<typeof MESSAGE_PATTERNS.X>` and each `firstValueFrom(client.send(...))`
to `sendMessage(client, ...)` (202 call sites); the rxjs-piped calls use `message$`.
The map is maintained by hand from now on.

Deviation from the plan: **results default to `unknown`**. Typing all 209 results
would mean declaring every Prisma include's wire shape, which is the
[response contracts](response-contracts.md) work. `MessageResults` lists only the
results a sender reads (token validation, tenant lookup in the guard, entity/node type
lists, image upload, health) with wire-format types (`TenantRecord`, not `Tenant`).
That already caught one wrong type: the tenant guard typed the result as `ITenant`
with `createdAt: Date`, but over TCP it is a string.

Mismatches the types found: bulk unsync / clear-by-type sent `null` filters to a
handler typed `string | undefined` (now `optionalNotNull` in the contracts); three
integration DTOs duplicated the gateway contracts with looser types (replaced by the
contract types); two handlers with inline pattern strings were dead code, one without
tenant scoping (removed).

Guards: the build fails when a `MESSAGE_PATTERNS` value has no payload entry
(`MESSAGE_PAYLOADS_COMPLETE`); `message-payloads.spec.ts` fails when a handler's
payload names another pattern, a handler uses an inline pattern, or code calls
`.send(` directly. Lint: 324 → ~200 backend findings; `no-unsafe-return` 106 → 0.
