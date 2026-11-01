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
| `metadata`  | Arbitrary JSON config     |

### Service
An instance of a service template.

| Field               | Notes                                    |
|---------------------|------------------------------------------|
| `serviceTemplateId` | FK → ServiceTemplate                    |
| `entityId`          | FK → Entity (required)                  |
| `entityVariantId`   | FK → EntityVariant (optional)           |
| `status`            | Current service status                  |
| `metadata`          | Instance-specific JSON data             |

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
