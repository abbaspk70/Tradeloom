import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import {
  ContentChangeSetSchema,
  ContentGuidelinesSchema,
  EntityAttributeValueResponseSchema,
  EntityPageResponseSchema,
  MenuSyncPreviewSchema,
  NodeGroupResponseSchema,
  NodePageResponseSchema,
  NodeQuerySchema,
  NodeResponseSchema,
  NodeTreeNodeResponseSchema,
  NodeTypeResponseSchema,
  ShopifyProductCountSchema,
  SyncMenuBodySchema,
  SyncResourcePageResponseSchema,
} from '@tradeloom/contracts';
import type { TradeloomApi } from './api';
import { asJson, asText, guarded, pageSummary, treeText } from './format';

const READ_ONLY = { readOnlyHint: true, openWorldHint: false } as const;
// A parent chain longer than this is a data error (a cycle); the path stops there
const MAX_PATH_DEPTH = 30;
// One call checks a brand's models; a few at a time keep within the store's API limits
const PRODUCT_COUNT_CHECKS_MAX = 50;
const PRODUCT_COUNT_CONCURRENCY = 4;

/** Runs work over items a few at a time, results in the items' order */
async function inBatches<T, R>(
  items: T[],
  size: number,
  work: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = [];
  for (let start = 0; start < items.length; start += size) {
    results.push(
      ...(await Promise.all(items.slice(start, start + size).map(work))),
    );
  }
  return results;
}

/** The tools every plan has, then those of the plan's catalog and store sync */
export function registerReadTools(
  server: McpServer,
  api: TradeloomApi,
  has: { catalog: boolean; storeSync: boolean },
): void {
  server.registerTool(
    'get_guidelines',
    {
      title: 'Content guidelines',
      description:
        "The shop's content guidelines (how its pages are built, collections, tone) and its SEO length limits. Read them at the start of every task.",
      annotations: READ_ONLY,
    },
    () =>
      guarded(async () => {
        const guidelines = await api.get(
          ContentGuidelinesSchema,
          '/business-profile/content-guidelines',
        );
        return asText(
          [
            guidelines.text.trim() ||
              '(The shop has not written guidelines yet: ask the person how they want pages built.)',
            '',
            `SEO title: at most ${guidelines.seoTitleMax} characters. SEO description: at most ${guidelines.seoDescriptionMax} characters.`,
            `Guidelines last saved: ${guidelines.updatedAt ?? 'never'}`,
          ].join('\n'),
        );
      }),
  );

  if (has.catalog) registerPageReadTools(server, api, has.storeSync);
  if (has.storeSync) registerStoreReadTools(server, api);
}

/** Pages, devices and page change sets (catalog); a page's store state only with store sync */
function registerPageReadTools(
  server: McpServer,
  api: TradeloomApi,
  storeSync: boolean,
): void {
  server.registerTool(
    'list_page_groups_and_types',
    {
      title: 'Page groups and types',
      description:
        'The page groups (e.g. the sections a device has pages in) and page types (what a page becomes in the store), with their ids as pages and drafts use them.',
      annotations: READ_ONLY,
    },
    () =>
      guarded(async () => {
        const [groups, types] = await Promise.all([
          api.get(z.array(NodeGroupResponseSchema), '/node-groups'),
          api.get(z.array(NodeTypeResponseSchema), '/node-types'),
        ]);
        return asJson({
          groups: groups.map(({ id, name }) => ({ id, name })),
          types: types.map(({ id, key, label, description }) => ({
            id,
            key,
            label,
            description,
          })),
        });
      }),
  );

  server.registerTool(
    'find_pages',
    {
      title: 'Find pages',
      description:
        "Search pages by name or slug, or list a parent's children ('root' for the top level), a group's, a type's or a device's pages. The filters combine with search: a word that is also part of other names (\"Skärm\" in \"Skärmskydd\") is narrowed with parentId, nodeGroupId or nodeTypeId. sort=position lists them as the store shows them (first shown first). Paginated: page, limit (max 100). Returns summaries; get_page has the texts.",
      inputSchema: NodeQuerySchema.shape,
      annotations: READ_ONLY,
    },
    (query) =>
      guarded(async () => {
        const result = await api.get(NodePageResponseSchema, '/nodes', query);
        return asJson({
          ...result.meta,
          pages: result.data.map(pageSummary),
          ...(result.meta.totalPages > 1 && {
            more: `${result.meta.total} pages match; this is page ${result.meta.page} of ${result.meta.totalPages}. To find fewer, combine search with parentId, nodeGroupId or nodeTypeId.`,
          }),
        });
      }),
  );

  server.registerTool(
    'get_page',
    {
      title: 'Get a page',
      description:
        'One page in full (texts, SEO, flags), with its parent path from the top, its children in list order, and its sync state in the store.',
      inputSchema: { id: z.guid() },
      annotations: READ_ONLY,
    },
    ({ id }) =>
      guarded(async () => {
        const [page, children, sync] = await Promise.all([
          api.get(NodeResponseSchema, `/nodes/${id}`),
          api.get(NodePageResponseSchema, '/nodes', {
            parentId: id,
            sort: 'position',
            limit: 100,
          }),
          storeSync
            ? api.get(
                SyncResourcePageResponseSchema,
                '/integrations/sync-resources',
                { resourceType: 'node', resourceId: id },
              )
            : null,
        ]);
        const parentPath: { id: string; name: string }[] = [];
        let parentId = page.parentId;
        for (let depth = 0; parentId && depth < MAX_PATH_DEPTH; depth++) {
          const parent = await api.get(
            NodeResponseSchema,
            `/nodes/${parentId}`,
          );
          parentPath.unshift({ id: parent.id, name: parent.name });
          parentId = parent.parentId;
        }
        return asJson({
          page,
          parentPath,
          children: {
            total: children.meta.total,
            pages: children.data.map(pageSummary),
          },
          store: sync?.data.map((resource) => ({
            provider: resource.provider,
            targetType: resource.targetType,
            syncStatus: resource.syncStatus,
            handle: resource.externalHandle,
            externalId: resource.externalId,
            lastSyncedAt: resource.lastSyncedAt,
            error: resource.errorMessage,
          })),
        });
      }),
  );

  server.registerTool(
    'page_tree',
    {
      title: 'Page tree',
      description:
        'Pages as an indented tree in list order (first shown first): names, ids and flags only. Give rootId for one subtree; depth limits the levels shown (default 3).',
      inputSchema: {
        rootId: z.guid().optional(),
        depth: z.number().int().min(1).max(10).default(3),
      },
      annotations: READ_ONLY,
    },
    ({ rootId, depth }) =>
      guarded(async () => {
        const roots = await api.get(
          z.array(NodeTreeNodeResponseSchema),
          '/nodes/tree',
          { rootId },
        );
        return asText(treeText(roots, depth));
      }),
  );

  server.registerTool(
    'find_devices',
    {
      title: 'Find devices',
      description:
        "Search the shop's devices (entities: brands, series, models) by name or slug, each with its image and alt text, its attribute values (e.g. colour, storage) and the pages linked to it. Paginated: page, limit (max 25).",
      inputSchema: {
        search: z.string().trim().min(1).max(100).optional(),
        entityTypeId: z.guid().optional(),
        page: z.number().int().min(1).default(1),
        limit: z.number().int().min(1).max(25).default(10),
      },
      annotations: READ_ONLY,
    },
    (query) =>
      guarded(async () => {
        const result = await api.get(
          EntityPageResponseSchema,
          '/entities',
          query,
        );
        const values = result.data.length
          ? await api.get(
              z.array(EntityAttributeValueResponseSchema),
              '/entity-attribute-values',
              { entityIds: result.data.map((device) => device.id).join(',') },
            )
          : [];
        const attributesOf = (entityId: string) => {
          const byKey: Record<string, string[]> = {};
          for (const row of values) {
            if (row.entityId !== entityId) continue;
            const { key } = row.attributeValue.attribute;
            (byKey[key] ??= []).push(row.attributeValue.label);
          }
          return byKey;
        };
        const devices = await Promise.all(
          result.data.map(async (device) => {
            const pages = await api.get(NodePageResponseSchema, '/nodes', {
              entityId: device.id,
              limit: 100,
            });
            return {
              id: device.id,
              name: device.name,
              slug: device.slug,
              parentId: device.parentId,
              entityTypeId: device.entityTypeId,
              image: device.image,
              imageAltText: device.imageAltText,
              attributes: attributesOf(device.id),
              pages: pages.data.map(
                ({ id, name, parentId, nodeGroupId, isPrimary }) => ({
                  id,
                  name,
                  parentId,
                  nodeGroupId,
                  isPrimary,
                }),
              ),
            };
          }),
        );
        return asJson({ ...result.meta, devices });
      }),
  );

  server.registerTool(
    'get_change_set',
    {
      title: 'Get a change set',
      description:
        "A change set's status and each draft's outcome (pending, applied, stale, failed with its error, left out, queued), with warnings.",
      inputSchema: { id: z.guid() },
      annotations: READ_ONLY,
    },
    ({ id }) =>
      guarded(async () => {
        const set = await api.get(
          ContentChangeSetSchema,
          `/content-drafts/${id}`,
        );
        return asJson({
          id: set.id,
          title: set.title,
          status: set.status,
          error: set.error,
          decidedAt: set.decidedAt,
          drafts: set.drafts.map((draft) => ({
            position: draft.position,
            action: draft.action,
            key: draft.key,
            page:
              draft.view.pageName ??
              (draft.payload.action === 'createNode'
                ? draft.payload.node.name
                : null),
            nodeId: draft.nodeId,
            status: draft.status,
            error: draft.error,
            warnings: draft.warnings,
          })),
        });
      }),
  );
}

/** The store's product counts and menu (store sync) */
function registerStoreReadTools(server: McpServer, api: TradeloomApi): void {
  server.registerTool(
    'store_product_counts',
    {
      title: 'Store product counts',
      description:
        'How many active products the store has for each check: a tag, a product type, or both (both must match). Check every page of a task in one call (up to 50), so a collection page is never drafted empty. A check that fails returns its error; the others still count.',
      inputSchema: {
        checks: z
          .array(
            z.strictObject({
              tag: z.string().trim().min(1).max(255).optional(),
              productType: z.string().trim().min(1).max(255).optional(),
            }),
          )
          .min(1)
          .max(PRODUCT_COUNT_CHECKS_MAX),
      },
      annotations: { ...READ_ONLY, openWorldHint: true },
    },
    ({ checks }) =>
      guarded(async () => {
        if (checks.some((check) => !check.tag && !check.productType))
          throw new Error('Give each check a tag, a product type or both');
        const counts = await inBatches(
          checks,
          PRODUCT_COUNT_CONCURRENCY,
          async (check) => {
            try {
              const { count, precision } = await api.get(
                ShopifyProductCountSchema,
                '/integrations/shopify/product-count',
                check,
              );
              return { ...check, count, precision };
            } catch (error) {
              return {
                ...check,
                error: error instanceof Error ? error.message : String(error),
              };
            }
          },
        );
        return asJson({ counts });
      }),
  );

  server.registerTool(
    'preview_menu',
    {
      title: 'Preview a menu sync',
      description:
        "What syncing a store menu from the pages would change (added, removed, moved, renamed, reordered, left out). Reads only; the sync itself is done by a person in Tradeloom. Pass the menu's settings as the shop uses them (see the guidelines).",
      inputSchema: SyncMenuBodySchema.shape,
      annotations: { ...READ_ONLY, openWorldHint: true },
    },
    (body) =>
      guarded(async () => {
        const preview = await api.post(
          MenuSyncPreviewSchema,
          '/integrations/shopify/menu-sync/preview',
          body,
        );
        // The whole new menu is long; the differences are what a reviewer reads
        const { items: _items, ...changes } = preview;
        return asJson(changes);
      }),
  );
}
