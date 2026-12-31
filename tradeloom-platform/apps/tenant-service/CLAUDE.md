# Tenant Service — CLAUDE.md

## Overview

Manages tenant (organisation) profiles. Each tenant is created automatically during user registration (in auth-service) and represents a single organisation/customer account.

## Port

```
4001 (TCP — internal only)
```

## Boundary

| | |
|---|---|
| **Owns** | The shop's own details: `Tenant`'s name, slug and settings (`TENANT_*`), `BusinessProfile`, `ShopLocation`, `ContentGuidelines`; the operator's `RetentionSettings` (one row) and deleting whole shops by them (docs/design/personal-data.md); deleting demo shops (the operator's Delete and expired demos, go-to-market.md M3); Tradeloom's own company details `OperatorProfile` (one row, empty until the company exists; docs/design/dashboard-redesign.md → Product values) |
| **Takes in** | TCP from the gateway only |
| **Reads, never writes** | `Tenant.approval` and `reviewedAt` (auth-service's), `Subscription.state` and `endedAt` (billing-service's), `User.role` (never the operator's own shop): which shops the retention periods delete. Deleting the tenant takes every row of the shop with it (the database's cascades) |
| **Answers (TCP)** | `TENANT_*` (the gateway checks tenant-id paths with `assertCanAccessTenant`), `SHOP_LOCATION_*`, `BUSINESS_PROFILE_*`, `CONTENT_GUIDELINES_*`, `RETENTION_SETTINGS_GET` / `_SAVE` (the owner area), `DEMO_DELETE` (a demo only, 404 `demoNotFound` otherwise), `OPERATOR_PROFILE_GET` (public `GET /company`) / `_SAVE` (`PUT /owner/company`) |
| **Calls** | After the write commits: `EventBusService.publishLocationEvent` (`sync-location`, and a note on `chat-index`) for location changes, `publishLookupChange` (`businessProfile`) when the profile is saved. No TCP calls |
| **Never** | Creates a shop or its people (auth-service, at signup); sets a shop's approval (auth-service) or its features, plan and chat allowance (billing-service); calls another service. Others read its tables read-only: notification-service (profile, first location), chat-service (profile, locations), integration-service (source data), node- and service-service (content guidelines) |

## Responsibilities

- CRUD operations on the `Tenant` model
- Tenant settings management (stored as `Json` in `settings` field)
- Tenant lookup by ID or slug
- The tenant's `ShopLocation`s (`/locations`: list, create, update, delete, reorder; writes take `tenant_admin` or `super_admin`)
- The tenant's `BusinessProfile` (`GET` / `PUT /business-profile`, gateway `business-profile.controller.ts`; saving takes `tenant_admin` or `super_admin`)
- The tenant's `ContentGuidelines` (`GET` / `PUT /business-profile/content-guidelines`): the shop's rules for the content agent (free text up to 20,000 characters) and the SEO title and description lengths drafts are checked against. Reading returns the defaults (70 / 160, `updatedAt: null`) until the shop saves; `GET` is open to `content:read` tokens, saving takes `tenant_admin` or `super_admin`. node-service reads the table read-only for its draft warnings

## Source Structure

```
src/
  tenant.module.ts       # Imports PrismaModule
  tenant.controller.ts   # TCP message handlers (@MessagePattern)
  tenant.service.ts      # Business logic — Prisma queries
  shop-location.controller.ts / .service.ts      # The shop's locations, in display order (position desc)
  business-profile.controller.ts / .service.ts  # The shop's profile: find, save (upsert of the whole profile, then a `businessProfile` lookup change on the sync-lookup queue: needs Redis, EventBusModule)
  content-guidelines.service.ts  # get (defaults until saved), save (upsert); handlers in business-profile.controller.ts
  retention/             # The operator's retention periods (docs/design/personal-data.md)
    shop-retention.service.ts    # get (the periods, when a change counts, the shops deleted in the next 30 days), save, deleteDue: rejected signups after rejectedSignupDays, ended shops after endedShopMonths, never the operator's; waits 24 h after a change; each delete repeats its condition (spec)
    shop-retention.worker.ts     # deleteDue and DemoShopsService.deleteExpired two minutes after start, then every 6 hours
    shop-retention.controller.ts # RETENTION_SETTINGS_GET / _SAVE
  demos/                 # Demo shops (docs/design/go-to-market.md M3)
    demo-shops.service.ts        # delete (a demo only), deleteExpired: past demoUntil without an open TeamInvite; each delete repeats its condition (spec)
    demo-shops.controller.ts     # DEMO_DELETE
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
| `bookingUrl` | Optional; may hold `{service_slug}`, `{service_name}`, `{entity_slug}` and `{entity_name}`, filled per repair (URL-encoded) |
| `locale` | `LOCALES` in `@tradeloom/contracts` (`sv-SE`, `en-GB`): the language of the labels sent to stores. A tenant without a profile gets `DEFAULT_LOCALE` (`sv-SE`) |
| `currency` | ISO 4217 (`CurrencySchema`), default `SEK`: every price the shop sends to a store is in it (sync data's `currency`, structured data, formatted prices). A tenant without a profile gets `DEFAULT_CURRENCY` (`SEK`) |

**ShopLocation** (any number per tenant, `@@unique([tenantId, slug])`)

| Field | Notes |
|---|---|
| `name`, `slug` | The slug is made from the name (`toSlug`) when not given |
| `street`, `district`, `postalCode`, `city`, `country` | `country` is ISO 3166-1 alpha-2, default `SE` |
| `latitude`, `longitude` | Optional |
| `phone`, `email` | Optional; the business profile's when empty |
| `openingHours` | Per weekday (`WEEKDAYS`), a list of `{ opens, closes }` (`HH:MM`); a day left out or empty is closed (`OpeningHoursSchema`) |
| `isActive`, `position` | Display order desc; a new location comes first |

See `docs/design/repair-page-data.md` → Shop.
