# API Gateway — CLAUDE.md

## Overview

The API Gateway is the single HTTP entry point for all frontend clients. It runs on **port 4000**, accepts REST requests, enforces authentication and tenant isolation, and proxies commands to downstream microservices via **NestJS TCP transport**.

No business logic lives here — it is purely a routing and security layer.

## Port

```
4000 (HTTP REST)
```

## Responsibilities

- Expose all REST endpoints under `/api/...`
- Validate JWT tokens (`JwtAuthGuard` applied globally via `APP_GUARD`)
- Enforce tenant isolation (`TenantGuard` applied globally via `APP_GUARD`)
- Forward requests to the correct downstream service using `ClientProxy.send()`
- Return upstream responses directly to the HTTP client

## Source Structure

```
src/
  app.module.ts              # Registers all TCP clients + global guards
  main.ts                    # Bootstrap — listens on port 4000
  controllers/               # One controller per downstream resource group
    auth.controller.ts
    tenant.controller.ts
    entity.controller.ts
    entity-type.controller.ts
    entity-attribute.controller.ts
    entity-attribute-value.controller.ts
    entity-variant.controller.ts
    node.controller.ts
    node-group.controller.ts
    node-type.controller.ts
    image.controller.ts
    service-template.controller.ts
    service.controller.ts
    external-connection.controller.ts
    sync-resource.controller.ts
    sync-job.controller.ts
    mapping-set.controller.ts
    field-mapping.controller.ts
    integration-log.controller.ts
    provider-metadata.controller.ts
    resource-type.controller.ts
    queue-monitor.controller.ts
    sync-target-config.controller.ts
    manual-sync.controller.ts
    manual-unsync.controller.ts
    collection-rule-set-template.controller.ts
    collection-rule-override.controller.ts
    shopify.controller.ts
  guards/
    jwt-auth.guard.ts          # Validates Bearer JWT, extracts user + tenant
    tenant.guard.ts            # Injects tenantId from header/token into request
  decorators/
    current-user.decorator.ts  # @GetUser() — extracts user from request
    tenant.decorator.ts        # @GetTenant() — extracts tenantId from request
    public.decorator.ts        # @Public() — skips JwtAuthGuard
    roles.decorator.ts         # @Roles() — role-based access control
```

## Downstream Service Clients

Registered in `app.module.ts` via `ClientsModule.registerAsync`:

| Constant          | Env Vars                              | Default Port |
|-------------------|---------------------------------------|--------------|
| `SERVICES.AUTH`   | `AUTH_SERVICE_HOST/PORT`              | 4002         |
| `SERVICES.TENANT` | `TENANT_SERVICE_HOST/PORT`            | 4001         |
| `SERVICES.ENTITY` | `ENTITY_SERVICE_HOST/PORT`            | 4003         |
| `SERVICES.NODE`   | `NODE_SERVICE_HOST/PORT`              | 4004         |
| `SERVICES.IMAGE`  | `IMAGE_SERVICE_HOST/PORT`             | 4005         |
| `SERVICES.SERVICE`| `SERVICE_SERVICE_HOST/PORT`           | 4006         |
| `SERVICES.INTEGRATION`| `INTEGRATION_SERVICE_HOST/PORT`   | 4007         |

Inject a client in a controller:
```typescript
constructor(@Inject(SERVICES.AUTH) private readonly authClient: ClientProxy) {}
```

## Guard Order

Both guards are applied globally via `APP_GUARD`. Guards run in registration order — `TenantGuard` first, then `JwtAuthGuard`. Use `@Public()` to bypass auth on public endpoints (e.g. login, signup).

## Conventions

- Each controller method calls `this.client.send(MESSAGE_PATTERN, payload)` and returns the observable/promise
- Message patterns are defined in `@app/shared` constants
- Controllers do NOT contain any business logic
- Request body DTOs are validated by downstream services (no `class-validator` decorators needed here)
- `tenantId` is always extracted by `TenantGuard` and injected into the forwarded payload

## Development

```bash
# From saas-platform/
npm run start:gateway:dev     # Start in watch mode
```
