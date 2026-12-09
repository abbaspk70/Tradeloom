import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import {
  CONTENT_DRAFTS_PER_REQUEST,
  ContentChangeSetSchema,
  CreateContentDraftsSchema,
  CreateNodeDraftSchema,
  ReorderNodesDraftSchema,
  SetCollectionRuleDraftSchema,
  UpdateNodeDraftSchema,
} from '@tradeloom/contracts';
import type { ContentDraftInput } from '@tradeloom/contracts';
import type { TradeloomApi } from './api';
import { asJson, guarded } from './format';

// Drafts only add to a change set; nothing changes until an admin approves it
const DRAFTING = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: false,
  openWorldHint: false,
} as const;

const { changeSetId, title, summary } = CreateContentDraftsSchema.shape;
const changeSetFields = {
  changeSetId: changeSetId.describe(
    'The change set to add to (from the first draft call of the task). Leave out only on the first call. A page update or collection rule for a page the set already has one for replaces it.',
  ),
  title: title.describe(
    'A new set: a short title, e.g. "Skärm pages for Galaxy S25". On a later call, replaces it.',
  ),
  summary: summary.describe(
    'A new set: what it does and why, which guideline or sibling page each kind of draft follows, and anything uncertain.',
  ),
};
type ChangeSetFields = {
  changeSetId?: string;
  title?: string;
  summary?: string;
};

// The tools fill in each draft's action
const NewPageSchema = CreateNodeDraftSchema.omit({ action: true });
const PageUpdateSchema = UpdateNodeDraftSchema.omit({ action: true });
const ReorderShape = ReorderNodesDraftSchema.omit({ action: true }).shape;
const CollectionRuleSchema = SetCollectionRuleDraftSchema.omit({
  action: true,
});

export function registerDraftTools(server: McpServer, api: TradeloomApi): void {
  /** Sends the drafts and reports the set and the drafts this call added. */
  const send = (fields: ChangeSetFields, drafts: ContentDraftInput[]) =>
    guarded(async () => {
      if (!fields.changeSetId && !(fields.title && fields.summary)) {
        throw new Error(
          'The first draft call of a task needs a title and a summary; later calls pass changeSetId.',
        );
      }
      const set = await api.post(ContentChangeSetSchema, '/content-drafts', {
        ...fields,
        drafts,
      });
      const added = set.drafts.slice(-drafts.length);
      return asJson({
        changeSetId: set.id,
        title: set.title,
        status: set.status,
        draftsInSet: set.drafts.length,
        added: added.map((draft) => ({
          position: draft.position,
          action: draft.action,
          key: draft.key,
          page:
            draft.view.pageName ??
            (draft.payload.action === 'createNode'
              ? draft.payload.node.name
              : null),
          parentPath: draft.view.parentPath,
          warnings: draft.warnings,
        })),
        next: 'Pass changeSetId to further draft calls. Nothing changes until an admin approves the set in Tradeloom → Drafts.',
      });
    });

  server.registerTool(
    'draft_pages',
    {
      title: 'Draft new pages',
      description:
        'Draft new pages: name, parent (a page id, "draft:<key>" of a page drafted earlier in the set, or null for the top level), texts, SEO, flags, device (entityId), group and type. Give a key to pages that later drafts refer to. No images or positions: order lists with draft_reorder.',
      inputSchema: {
        ...changeSetFields,
        pages: z.array(NewPageSchema).min(1).max(CONTENT_DRAFTS_PER_REQUEST),
      },
      annotations: DRAFTING,
    },
    ({ pages, ...fields }) =>
      send(
        fields,
        pages.map((page) => ({ action: 'createNode', ...page })),
      ),
  );

  server.registerTool(
    'draft_page_updates',
    {
      title: 'Draft page changes',
      description:
        'Draft changes to existing pages: per page, only the fields that change (texts, SEO, flags, parent, group, type, device). A page edited by someone before approval is skipped, never overwritten. One update per page per set: drafting a page again (same changeSetId) replaces its update whole.',
      inputSchema: {
        ...changeSetFields,
        updates: z
          .array(PageUpdateSchema)
          .min(1)
          .max(CONTENT_DRAFTS_PER_REQUEST),
      },
      annotations: DRAFTING,
    },
    ({ updates, ...fields }) =>
      send(
        fields,
        updates.map((update) => ({ action: 'updateNode', ...update })),
      ),
  );

  server.registerTool(
    'draft_reorder',
    {
      title: 'Draft a list order',
      description:
        'Draft a list\'s new order: the parent (id, "draft:<key>" or null for the top level) and every page of the list exactly once, first shown first, including pages drafted in this set.',
      inputSchema: { ...changeSetFields, ...ReorderShape },
      annotations: DRAFTING,
    },
    ({ parentId, nodeIds, ...fields }) =>
      send(fields, [{ action: 'reorderNodes', parentId, nodeIds }]),
  );

  server.registerTool(
    'draft_collection_rules',
    {
      title: 'Draft collection rules',
      description:
        'Draft the store collection rules of product pages (each an id or "draft:<key>"): which products each shows. All the pages of a task go in one call. Rules have a column (tag, product_type, title), a relation (equals, contains, not_contains, starts_with) and a condition; matchPolicy all (every rule) or any. Each replaces its page\'s current rule once approved; drafting a page\'s rule again in the same set replaces that draft.',
      inputSchema: {
        ...changeSetFields,
        collections: z
          .array(CollectionRuleSchema)
          .min(1)
          .max(CONTENT_DRAFTS_PER_REQUEST),
      },
      annotations: DRAFTING,
    },
    ({ collections, ...fields }) =>
      send(
        fields,
        collections.map((collection) => ({
          action: 'setCollectionRule',
          ...collection,
        })),
      ),
  );
}
