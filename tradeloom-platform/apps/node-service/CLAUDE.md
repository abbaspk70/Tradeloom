# Node Service — CLAUDE.md

## Overview

Manages content nodes — the CMS/catalogue layer of the platform. Nodes represent publishable content items (e.g. product pages, collection pages) that belong to entities. They can be grouped and have typed classifications.

## Port

```
4004 (TCP — internal only)
```

## Boundary

| | |
|---|---|
| **Owns** | Content: `NodeType`, `NodeGroup`, `Node` (pages), content change sets and drafts |
| **Takes in** | TCP from the gateway; `NODE_UPDATE_IMAGE` from image-service (a copied image's address) |
| **Reads, never writes** | `Entity` (a page's linked entity), `ContentGuidelines` (tenant-service's: the drafts' length warnings) |
| **Answers (TCP)** | `NODE_*`, `NODE_TYPE_*`, `NODE_GROUP_*`, `CONTENT_*` (drafts and change sets) |
| **Calls** | image-service over TCP. After the write commits: `publishNodeEvent` (`sync-node`), `publishLookupChange`, `announceCascade`, and `requestCollectionRule` on the `content-collection-rule` queue for an approved draft's collection rule |
| **Never** | Writes entities or services; calls integration-service; adds pages to the chat's knowledge (nodes are not in it) |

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
  content-drafts/         # Change sets the content agent drafts; applied only when an admin approves
    content-draft.controller.ts  # TCP handlers CONTENT_DRAFTS_CREATE, CONTENT_CHANGE_SET_FIND_ALL/FIND_ONE/APPROVE/REJECT, CONTENT_DRAFT_EDIT
    content-draft.service.ts     # create (checks, then stores), findPage, findOne, editDraft (an admin's edit), approve (applies in order), reject
    content-draft-checks.ts      # checkDrafts: what can be checked before writing (pages, refs, slugs, lists, SEO warnings)
    content-draft-views.ts       # draftViews: what each draft changes, by name (parent path, current values, list before/after)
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

## Content drafts

An API client with a `pages:draft` token (the content agent, `docs/design/content-agent.md`) sends a change set: a title, a summary and drafts, applied in order. Actions: `createNode` (a `key` names the page for later drafts as `draft:<key>`), `updateNode`, `reorderNodes` (exactly the list's pages: the ones now plus the set's new ones), `setCollectionRule`. Images and positions are not drafted.

- **Create** checks everything it can without writing (`checkDrafts`): every page, entity, group and type named is in the tenant, a `draft:` ref names a page drafted before it, slugs are free, one update and one collection rule per page and provider in a request. Any error refuses the whole request (400) and stores nothing. SEO texts longer than the tenant's `ContentGuidelines` limits are warnings, stored with the draft. An update stores the page's `updatedAt` (`baseUpdatedAt`). `changeSetId` adds drafts to a pending set; a page's update or collection rule (same page and provider) the set already has is **replaced** in its place, whole (`replaceKey`; new pages and list orders are never replaced: later drafts refer to them), and the set's other drafts are checked as context only.
- **Approve** (admins only, at the gateway) claims the set with `updateMany` (`pending` → `applying`, so a second approval gets 409; only at the `updatedAt` the approver saw, `seenUpdatedAt`, so drafts added or replaced since are never applied unseen: 409, the screen reloads the set; adding drafts sets `updatedAt`), marks the drafts the approver left out `excluded`, then applies the rest one by one through `NodeService.create/update/reorder` (each its own transaction, events after commit). A page edited since drafting, or a list changed since, is skipped as `stale`. A failure stops the set (`failed`, with the error); drafts applied before it stay applied. `setCollectionRule` cannot be applied here (collection rules belong to integration-service): it is published as a `CollectionRuleRequest` on the `content-collection-rule` queue and the draft becomes `queued`.
- **Edit** (`editDraft`, admins only at the gateway, `PUT /content-drafts/:id/drafts/:draftId`, no token scope): an admin replaces a page change (`updateNode`, same page) whole before approving; checked like a drafted one (`checkDrafts`, the set's other drafts as context), the page's `updatedAt` read again. Only at the set's version the admin saw (`seenUpdatedAt`, conditional `updateMany` that moves `updatedAt` on; 409 otherwise). New pages, list orders and collection rules are not edited here.
- Pending sets older than 30 days are rejected when the list is read.
- node-service reads `ContentGuidelines` (tenant-service's table) read-only, for the SEO limits.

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
