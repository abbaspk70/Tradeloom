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

## Source Structure

```
src/
  tenant.module.ts       # Imports PrismaModule
  tenant.controller.ts   # TCP message handlers (@MessagePattern)
  tenant.service.ts      # Business logic — Prisma queries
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
