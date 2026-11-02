# Service Service — CLAUDE.md

## Overview

Manages service templates and service instances. A `ServiceTemplate` defines a reusable service schema; a `Service` is an instance of that template linked to a specific entity and optionally an entity variant.

## Port

```
4006 (TCP — internal only)
```

## Responsibilities

- CRUD for `ServiceTemplate` and `Service`
- Linking services to entities and entity variants
- Emits domain events via `EventBusService` on create/update/delete

## Source Structure

```
src/
  service.module.ts              # Imports PrismaModule, EventBusModule
  service-template.controller.ts # TCP handlers for ServiceTemplate CRUD
  service-template.service.ts
  service.controller.ts          # TCP handlers for Service CRUD
  service.service.ts
  service-events.ts              # ServiceEvents: builds and publishes the sync events (data integration-service syncs with)
  service-import.service.ts      # ServiceImportService: CSV bulk import and generation from templates
  custom-field.controller.ts     # TCP handlers for CustomField CRUD, usage, delete
  custom-field.service.ts        # CustomFieldService: definitions; applyChanges checks and merges customFields on every write
  variant-schema.ts              # A service template's variantSchema JSON as the code reads it
  main.ts
```

## Key Models (Prisma)

### ServiceTemplate
Defines the schema/configuration for a category of services.

| Field       | Notes                     |
|-------------|---------------------------|
| `key`       | Unique per tenant         |
| `name`      | Display name              |

### Service
An instance of a service template.

| Field               | Notes                                    |
|---------------------|------------------------------------------|
| `serviceTemplateId` | FK → ServiceTemplate                    |
| `entityId`          | FK → Entity (required)                  |
| `entityVariantId`   | FK → EntityVariant (optional)           |
| `availability`, `leadTimeDays`, `durationMinutes` | Repair page details |
| `campaignPrice`, `campaignStartsAt`, `campaignEndsAt` | A campaign (no start = from now, no end = until removed); `campaignColumns` checks the order. `ServiceEvents.publish` queues a re-sync at each future start and end |

### CustomField
A field the shop adds to repair types and repairs, for data the store only shows (symptoms, what is included).

| Field       | Notes |
|-------------|-------|
| `key`       | Unique per tenant; the key in `customFields` maps and in mappings (`customFields.<key>`). Fixed once created, like `type` and `appliesTo` |
| `appliesTo` | `serviceTemplate` (set on a template, overridable per service) or `service` (per service only) |
| `type`      | `text`, `number`, `boolean`, `textList` |

`ServiceTemplate.customFields` and `Service.customFields` hold the values (`{ key: value }`, empty values removed). Every write that takes `customFields` (create, update, CSV imports) goes through `CustomFieldService.applyChanges`: unknown keys, a per-service field on a template, or a value of the wrong type are a 400 naming each problem; a key not sent keeps its value, `null` clears it. A service's sync data sends `customFields` resolved (its own values over its template's, `resolveCustomFields`) and the template's own under `serviceTemplate.customFields`; a template edit re-syncs its services through the `serviceTemplate` lookup rules. Deleting a field in use needs `cascade` (409 otherwise, `GET /custom-fields/:id/usage` counts the records): its values are cleared in the same transaction and the affected templates and services are re-synced after commit.

## Service ↔ Entity/Variant Relationship

- A service is always linked to an entity
- Optionally scoped to a specific entity variant (e.g., "Repair service for iPhone 15 Pro — 256GB")
- The `service.id` is used as `resourceId` in `SyncResource` when `resourceType = 'service'`

## Events Emitted

Service create/update/delete events are published via `EventBusService` for downstream sync triggers in integration-service.

## Multi-Tenancy

All queries filter by `tenantId`. `@@unique([tenantId, key])` on ServiceTemplate.

## Development

```bash
# From tradeloom-platform/
npm run start:service:dev
```
