# Tenant Service — CLAUDE.md

## Overview

Manages tenant (organisation) profiles. Each tenant is created automatically during user registration (in auth-service) and represents a single organisation/customer account.

## Port

```
4001 (TCP — internal only)
```

## Responsibilities

- CRUD operations on the `Tenant` model
- Tenant settings management (stored as `Json` in `settings` field)
- Tenant lookup by ID or slug
- The tenant's `BusinessProfile` (`GET` / `PUT /business-profile`, gateway `business-profile.controller.ts`; saving takes `tenant_admin` or `super_admin`)

## Source Structure

```
src/
  tenant.module.ts       # Imports PrismaModule
  tenant.controller.ts   # TCP message handlers (@MessagePattern)
  tenant.service.ts      # Business logic — Prisma queries
  business-profile.controller.ts / .service.ts  # The shop's profile: find, save (upsert of the whole profile, then a `businessProfile` lookup change on the sync-lookup queue: needs Redis, EventBusModule)
  main.ts                # Bootstrap — listens on TCP port 4001
```

## Key Model (Prisma)

**Tenant**

| Field      | Type      | Notes                            |
|------------|-----------|----------------------------------|
| `id`       | UUID      | Primary key                      |
| `name`     | String    |                                  |
| `slug`     | String    | Globally unique                  |
| `domain`   | String?   | Optional custom domain           |
| `isActive` | Boolean   | Default `true`                   |
| `settings` | Json?     | Arbitrary tenant config          |

## Message Patterns

| Pattern               | Description                        |
|-----------------------|------------------------------------|
| `TENANT.GET_BY_ID`    | Fetch tenant by UUID               |
| `TENANT.GET_BY_SLUG`  | Fetch tenant by slug               |
| `TENANT.UPDATE`       | Update name/domain/settings        |
| `TENANT.DEACTIVATE`   | Set `isActive = false`             |

## Multi-Tenancy Notes

- Each authenticated request carries a `tenantId` extracted by `TenantGuard` at the gateway
- This service is the source of truth for tenant metadata
- All other services reference tenants by `tenantId` foreign key

## Development

```bash
# From tradeloom-platform/
npm run start:tenant:dev
```

**BusinessProfile** (one per tenant, `tenantId` unique; none until the shop saves one)

| Field | Notes |
|---|---|
| `name` | Required |
| `website`, `email`, `phone` | Optional; a save without one clears it |
| `bookingUrl` | Optional; may hold `{service_slug}` and `{entity_slug}`, filled per repair |
| `locale` | `LOCALES` in `@tradeloom/contracts` (`sv-SE`, `en-GB`): the language of the labels sent to stores. A tenant without a profile gets `DEFAULT_LOCALE` (`sv-SE`) |

See `docs/design/repair-page-data.md` → Shop.
