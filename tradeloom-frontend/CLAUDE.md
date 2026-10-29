# tradeloom-frontend — CLAUDE.md

## Overview

Next.js 16 frontend for Tradeloom, the multi-tenant SaaS platform. Uses the App Router with two route groups: `(auth)` for public pages and `(dashboard)` for authenticated pages. All API calls go to the API Gateway at `NEXT_PUBLIC_API_URL`.

## Tech Stack

- **Next.js 16** with App Router
- **React 19**
- **Tailwind CSS 4**
- **TypeScript 5**

## Development

```bash
npm run dev       # Start dev server (port 4010)
npm run build     # Production build
npm run lint      # ESLint
```

## Source Structure

```
src/
  app/
    layout.tsx                  # Root layout — wraps all pages
    page.tsx                    # Root redirect → /login or /dashboard
    globals.css                 # Global Tailwind styles
    (auth)/                     # Public routes — no auth required
      login/page.tsx
      signup/page.tsx
      forgot-password/page.tsx
    (dashboard)/                # Protected routes — requires auth
      layout.tsx                # Dashboard shell with sidebar/nav
      dashboard/page.tsx        # Home/stats page
      entities/page.tsx         # Entity tree management
      entity-types/page.tsx
      entity-attributes/page.tsx
      entity-variants/page.tsx
      nodes/page.tsx            # Node tree management
      node-types/page.tsx
      node-groups/page.tsx
      services/page.tsx
      service-templates/page.tsx
      settings/page.tsx
      integrations/
        page.tsx                # Integration hub
        shopify/
          [connectionId]/       # Per-connection Shopify settings

  components/
    ui/                         # Reusable design system components
      Button.tsx
      Card.tsx / CardHeader.tsx
      EmptyState.tsx
      Modal.tsx                 # Backdrop + close button, size prop: sm/md/lg/xl/2xl/3xl/4xl
      PageHeader.tsx
      SearchableSelect.tsx      # Filterable dropdown with search, clear button
      index.ts                  # Re-exports all ui components

    entities/                   # Entity feature components
      EntityForm.tsx
      EntityTreeView.tsx
      EntityDetails.tsx
      EntityImportModal.tsx
      EntityVariantManager.tsx

    nodes/                      # Node feature components
      NodeForm.tsx
      NodeTreeView.tsx
      NodeDetails.tsx
      NodeImportModal.tsx

    services/                   # Service feature components
      GenerateServiceModal.tsx
      ServiceImportModal.tsx

    entity-attributes/          # Attribute management
    integrations/               # Integration feature components
      ConnectionForm.tsx
      ConnectionList.tsx
      CollectionRules.tsx           # Collection rule tab container
      CollectionRuleTemplateList.tsx
      CollectionRuleTemplateForm.tsx
      CollectionRuleOverrideList.tsx # Lists overrides with node name display
      CollectionRuleOverrideForm.tsx # Create/edit override with SearchableSelect + syncNow
      IntegrationLogList.tsx
      ManualSync.tsx                # Bulk sync by type (entity/node/service)
      ManualUnsync.tsx
      MappingConfigList.tsx
      MappingSetForm.tsx
      MenuSync.tsx
      QueueMonitor.tsx
      SalesChannelConfig.tsx
      SyncJobList.tsx
      SyncTargetConfigList.tsx
      SyncedCollectionList.tsx

  contexts/
    AuthContext.tsx              # JWT auth state, getToken(), login/logout

  lib/
    api.ts                      # All API calls — fetchApi + per-domain API objects

  types/
    index.ts                    # Shared TypeScript types
```

## Authentication

- Tokens are stored in `localStorage` under key `auth_tokens` (JSON: `{ accessToken, refreshToken, expiresIn }`)
- Tenant ID stored under `tenant_id`
- `AuthContext` provides `getToken()`, `login()`, `logout()`, `user`
- Auto refresh: `fetchApi` intercepts 401 responses and attempts token refresh via `/api/auth/refresh`
- All protected API calls pass `Authorization: Bearer <token>` and `x-tenant-id: <tenantId>` headers

## Shared Contracts (`@tradeloom/contracts`)

Request bodies sent to the API are typed from the backend's Zod schemas (npm workspace package `packages/contracts`):

```typescript
// src/types/index.ts
import type { z } from 'zod';
import type * as Contracts from '@tradeloom/contracts';
export type CreateEntityData = z.input<typeof Contracts.CreateEntitySchema>;
```

- Use `z.input` (what the client sends), not `z.infer` (after server-side transforms).
- API functions in `src/lib/api/` take these types — never re-declare request shapes inline.
- `next.config.ts` lists `@tradeloom/contracts` in `transpilePackages` (it ships TypeScript) and sets `turbopack.root` to the repo root.
- Response types: where `@tradeloom/contracts` has a response schema (entity, node, service and integration resource endpoints so far), the type is an alias of it (`type Entity = Contracts.EntityResponse`) and the API function calls `fetchParsed(Contracts.EntityResponseSchema, ...)`, which checks the response outside production (warn-only). Elsewhere response types still extend the generated wire-format records by hand (`interface X extends Omit<Contracts.XRecord, ...>`); move them to response schemas when touching them — see `docs/tech-debt/response-contracts.md`.
- Status unions (`SyncStatus`, `SyncJobStatus`, `LogLevel`) are derived from the contract constants the API validates against.

## API Layer (`src/lib/api/`)

One module per feature, all re-exported from `src/lib/api/index.ts`, so always import from `@/lib/api`:

```
client.ts            fetchApi (auth header, x-tenant-id, token refresh), fetchParsed (+ response check), ApiError
auth.ts              authApi
entities.ts          entityApi, entityTypeApi, entityVariantApi, entityAttributeApi, entityAttributeValueApi
nodes.ts             nodeApi, nodeTypeApi, nodeGroupApi
services.ts          serviceApi, serviceTemplateApi
connections.ts       externalConnectionApi, providerMetadataApi, resourceTypeApi
mappings.ts          mappingSetApi, fieldMappingApi, syncTargetConfigApi
sync.ts              syncResourceApi, syncJobApi, integrationLogApi, queueMonitorApi, manualSyncApi, manualUnsyncApi
collection-rules.ts  collectionRuleSetTemplateApi, collectionRuleOverrideApi
shopify.ts           shopifyApi
```

Each object groups methods for a domain:

```typescript
// Usage pattern:
const result = await nodeApi.getAll(token);
const created = await entityApi.create(token, dto);

// Key API objects:
entityApi, entityTypeApi, entityAttributeApi, entityAttributeValueApi, entityVariantApi
nodeApi, nodeTypeApi, nodeGroupApi
serviceApi, serviceTemplateApi
externalConnectionApi, syncResourceApi, syncJobApi
mappingSetApi, fieldMappingApi
manualSyncApi, manualUnsyncApi
collectionRuleSetTemplateApi, collectionRuleOverrideApi
integrationLogApi, syncTargetConfigApi, queueMonitorApi
shopifyApi
```

### `manualSyncApi` methods

| Method                                | Description                                  |
|---------------------------------------|----------------------------------------------|
| `syncNode(token, nodeId)`             | Sync one node to all its sync resources      |
| `syncEntity(token, entityId)`         | Sync one entity                              |
| `syncService(token, serviceId)`       | Sync one service                             |
| `syncAllEntities(token, filter?)`     | Bulk sync all entities (optional type key)   |
| `syncAllNodes(token, filter?)`        | Bulk sync all nodes (optional type key)      |
| `syncAllServices(token, filter?)`     | Bulk sync all services (optional template key) |

## UI Component Notes

### `SearchableSelect`
Located at `src/components/ui/SearchableSelect.tsx`. Props:

```typescript
interface SearchableSelectProps {
  options: SearchableSelectOption[];  // { value, label, description? }
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  required?: boolean;                 // Hides clear button if true
}
```

Auto-focuses search input when opened. Filters by both `label` and `description`.

### `Modal`
Located at `src/components/ui/Modal.tsx`. Always use this for overlays.

```typescript
<Modal isOpen={bool} onClose={fn} title="..." size="2xl">
  {children}
</Modal>
```

Sizes: `sm | md | lg | xl | 2xl | 3xl | 4xl`

## Conventions

- **Feature-based component folders** — one folder per domain under `components/`
- **Client components** — add `'use client'` for components using hooks/state
- **No server actions** — all data fetching is client-side via `api.ts`
- **Error handling** — page-level `onError`/`onSuccess` props passed down to feature components
- **Loading state** — `isLoading: string | null` pattern for tracking which specific operation is loading
- **Parallel data fetching** — use `Promise.all` when multiple independent requests are needed

## Environment Variables

```
NEXT_PUBLIC_API_URL   # API Gateway URL (default: http://localhost:4000/api)
```
