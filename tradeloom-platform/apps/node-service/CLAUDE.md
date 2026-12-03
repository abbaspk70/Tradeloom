# Node Service — CLAUDE.md

## Overview

Manages content nodes — the CMS/catalogue layer of the platform. Nodes represent publishable content items (e.g. product pages, collection pages) that belong to entities. They can be grouped and have typed classifications.

## Port

```
4004 (TCP — internal only)
```

## Responsibilities

- CRUD for `Node`, `NodeType`, `NodeGroup`
- Hierarchical node trees (parent/child via `parentId`)
- SEO and content metadata per node
- Node grouping and classification by `NodeType`
- Emits domain events via `EventBusService` on create/update/delete

## Source Structure

```
src/
  node.module.ts          # Imports PrismaModule, EventBusModule, ClientsModule (IMAGE)
  node.controller.ts      # TCP handlers for Node CRUD
  node.service.ts
  node-events.ts          # NodeEvents: publishes the sync events (no data: integration-service loads it)
  node-import.service.ts  # NodeImportService: CSV bulk import (parent and entity by id, slug or name; group by id or name; type by id, key or label; RecordIndex)
  node-type.controller.ts # TCP handlers for NodeType CRUD
  node-type.service.ts
  node-group.controller.ts # TCP handlers for NodeGroup CRUD
  node-group.service.ts
  main.ts
```

## Key Models (Prisma)

### NodeType
Classifies nodes (e.g. `collection`, `page`, `product`).

| Field   | Notes             |
|---------|-------------------|
| `key`   | Unique per tenant |
| `label` | Display name      |

### NodeGroup
Organises related nodes into named groups.

| Field     | Notes                  |
|-----------|------------------------|
| `name`    |                        |
| `iconUrl` | Optional display icon  |
| `position`| Sort order             |

### Node
The core content record.

| Field         | Notes                                    |
|---------------|------------------------------------------|
| `name`        | Display name                             |
| `slug`        | Unique per tenant                        |
| `handle`      | URL-friendly identifier (e.g. Shopify)  |
| `nodeTypeId`  | FK → NodeType                            |
| `nodeGroupId` | FK → NodeGroup                           |
| `entityId`    | FK → Entity (links content to product)  |
| `parentId`    | Self-referential hierarchy               |
| `seoTitle`    | SEO metadata                             |
| `seoDescription` | SEO metadata                          |

## Lists

`NODE_FIND_ALL` (`GET /nodes`) is paginated and filters in the query (`NodeQuerySchema`): `search` (name or slug), `parentId` (`root` for the top level), `nodeGroupId`, `nodeTypeId`, `entityId`; `sort=position` lists as the screens do (highest position first), `name` alphabetically. The tree (`NODE_FIND_TREE`) carries `NODE_TREE_COLUMNS` only.

## Node ↔ Entity Relationship

Each node can be linked to an entity via `entityId`. This is the key bridge between the catalogue (entity-service) and the content/sync layer (node-service + integration-service).

The `node.id` is used as `resourceId` in `SyncResource` when the resource type is `node`.

## Events Emitted

Node create/update/delete events are published via `EventBusService` for downstream sync triggers.

## Image Integration

Every stored image is on Cloudinary (`docs/design/images.md`). Create and update store an image through `imageToSave` (`@app/shared`): `null` or empty clears it, a Cloudinary address is stored, any other address is copied by image-service first (a 400 naming it when the copy fails). The CSV import cannot wait for copies: it saves and syncs the row, queues the copy (`queueImageUpload` with `expectedImage`), and image-service writes the copy back through `updateImage` only while the record still has that image. After an update, a write-back or a delete, `releaseImages` deletes the tenant's own Cloudinary images let go of that no entity or page uses (by public id).

## Multi-Tenancy

All queries filter by `tenantId`. `@@unique([tenantId, slug])` on Node.

## Development

```bash
# From tradeloom-platform/
npm run start:node:dev
```
