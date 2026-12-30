import { z } from 'zod';
import { CONTRACT_MESSAGES } from './contract-messages.contracts';
import {
  ContentChangeSetRecordSchema,
  ContentChangeSetStatusValues,
  ContentDraftRecordSchema,
  ContentGuidelinesRecordSchema,
} from './records.generated';
import {
  PageQuerySchema,
  ProviderSchema,
  paginatedResponse,
} from './common.contracts';
import { CreateNodeSchema, UpdateNodeSchema } from './node.contracts';
import {
  CollectionRuleOverrideRuleSchema,
  MatchPolicySchema,
} from './integration.contracts';

// Content work drafted by an API client (the content agent) and applied only when an
// admin approves it (docs/design/content-agent.md, designs 2 and 3a).

// ==================== Content guidelines ====================

export const CONTENT_GUIDELINES_MAX_LENGTH = 20_000;

export const SaveContentGuidelinesSchema = z.strictObject({
  text: z.string().max(CONTENT_GUIDELINES_MAX_LENGTH),
  seoTitleMax: z.number().int().min(10).max(300),
  seoDescriptionMax: z.number().int().min(10).max(1000),
});
export type SaveContentGuidelinesDto = z.infer<
  typeof SaveContentGuidelinesSchema
>;

/** The defaults until the shop saves its own (updatedAt null). */
export const DEFAULT_CONTENT_GUIDELINES = {
  text: '',
  seoTitleMax: 70,
  seoDescriptionMax: 160,
} as const;

export const ContentGuidelinesSchema = ContentGuidelinesRecordSchema.pick({
  text: true,
  seoTitleMax: true,
  seoDescriptionMax: true,
}).extend({ updatedAt: z.iso.datetime().nullable() });
export type ContentGuidelines = z.infer<typeof ContentGuidelinesSchema>;

// ==================== Drafts ====================

const DRAFT_KEY = /^[A-Za-z0-9_-]{1,50}$/;
export const DRAFT_REF_PREFIX = 'draft:';

/** A createNode draft's name for the page it creates, unique in its change set. */
export const DraftKeySchema = z
  .string()
  .regex(DRAFT_KEY, CONTRACT_MESSAGES.draftKey);

/** An existing page's id, or "draft:<key>": the page a createNode draft of the set creates. */
export const NodeRefSchema = z.union([
  z.guid(),
  z
    .string()
    .regex(
      new RegExp(`^${DRAFT_REF_PREFIX}[A-Za-z0-9_-]{1,50}$`),
      'A page id or "draft:<key>"',
    ),
]);

// Drafts never set images (no pictures from other sites) or positions (lists are
// ordered with reorderNodes)
const DraftNodeShape = CreateNodeSchema.omit({ image: true, position: true });

export const CreateNodeDraftSchema = z.strictObject({
  action: z.literal('createNode'),
  key: DraftKeySchema.optional(),
  node: DraftNodeShape.extend({ parentId: NodeRefSchema.nullish() }),
});

export const UpdateNodeDraftSchema = z.strictObject({
  action: z.literal('updateNode'),
  nodeId: z.guid(),
  changes: UpdateNodeSchema.omit({ image: true, position: true }).refine(
    (changes) => Object.keys(changes).length > 0,
    CONTRACT_MESSAGES.atLeastOneChange,
  ),
});

export const ReorderNodesDraftSchema = z.strictObject({
  action: z.literal('reorderNodes'),
  // null: the top level
  parentId: NodeRefSchema.nullable(),
  // Every page of the list, first shown first
  nodeIds: z.array(NodeRefSchema).min(1).max(1000),
});

export const SetCollectionRuleDraftSchema = z.strictObject({
  action: z.literal('setCollectionRule'),
  nodeId: NodeRefSchema,
  provider: ProviderSchema.default('shopify'),
  matchPolicy: MatchPolicySchema,
  rules: z.array(CollectionRuleOverrideRuleSchema).min(1).max(100),
});

export const ContentDraftInputSchema = z.discriminatedUnion('action', [
  CreateNodeDraftSchema,
  UpdateNodeDraftSchema,
  ReorderNodesDraftSchema,
  SetCollectionRuleDraftSchema,
]);
export type ContentDraftInput = z.infer<typeof ContentDraftInputSchema>;
export type CreateNodeDraft = z.infer<typeof CreateNodeDraftSchema>;
export type UpdateNodeDraft = z.infer<typeof UpdateNodeDraftSchema>;
export type ReorderNodesDraft = z.infer<typeof ReorderNodesDraftSchema>;
export type SetCollectionRuleDraft = z.infer<
  typeof SetCollectionRuleDraftSchema
>;

export const CONTENT_DRAFTS_PER_REQUEST = 500;

// POST /content-drafts: a new change set (title and summary), or more drafts for a
// pending one (changeSetId; a title or summary given replaces the set's)
export const CreateContentDraftsSchema = z
  .strictObject({
    changeSetId: z.guid().optional(),
    title: z.string().trim().min(1).max(200).optional(),
    summary: z.string().trim().min(1).max(10_000).optional(),
    drafts: z
      .array(ContentDraftInputSchema)
      .min(1)
      .max(CONTENT_DRAFTS_PER_REQUEST),
  })
  .refine((body) => body.changeSetId || (body.title && body.summary), {
    message: CONTRACT_MESSAGES.changeSetNeedsTitle,
  });
export type CreateContentDraftsDto = z.infer<typeof CreateContentDraftsSchema>;

export const ContentChangeSetQuerySchema = PageQuerySchema.extend({
  status: z.enum(ContentChangeSetStatusValues).optional(),
});
export type ContentChangeSetQuery = z.infer<typeof ContentChangeSetQuerySchema>;

export const ApproveContentChangeSetSchema = z.strictObject({
  // Drafts the approver leaves out
  excludeDraftIds: z
    .array(z.guid())
    .max(CONTENT_DRAFTS_PER_REQUEST)
    .default([]),
  // The set's updatedAt as the approver saw it: drafts added or replaced since make
  // the approval a 409, so nothing is applied that the approver did not see
  seenUpdatedAt: z.iso.datetime(),
});
export type ApproveContentChangeSetDto = z.infer<
  typeof ApproveContentChangeSetSchema
>;

// PUT /content-drafts/:id/drafts/:draftId: an admin edits a page change before
// approving (same page; checked as when drafted). Only at the set's version the admin
// saw: drafts added or replaced since make it a 409
export const EditContentDraftSchema = z.strictObject({
  draft: UpdateNodeDraftSchema,
  seenUpdatedAt: z.iso.datetime(),
});
export type EditContentDraftDto = z.infer<typeof EditContentDraftSchema>;

// ==================== Responses ====================

/** What a draft changes, read when shown: names, not ids. */
export const ContentDraftViewSchema = z.object({
  /** The page's name (an update, a collection rule) */
  pageName: z.string().nullable(),
  /** Names from the top down to the new page's parent ("(new) " marks drafted ones) */
  parentPath: z.array(z.string()),
  /** updateNode: the page's current value of each changed field */
  current: z.record(z.string(), z.unknown()),
  /** reorderNodes: the list now and after, by name */
  before: z.array(z.string()),
  after: z.array(z.string()),
  /** createNode, updateNode: the ids in the page's fields (parent, entity, page group, page type) by name */
  names: z.record(z.string(), z.string()),
});
export type ContentDraftView = z.infer<typeof ContentDraftViewSchema>;

export const ContentDraftSchema = ContentDraftRecordSchema.extend({
  payload: ContentDraftInputSchema,
  view: ContentDraftViewSchema,
});
export type ContentDraft = z.infer<typeof ContentDraftSchema>;

export const ContentChangeSetSummarySchema =
  ContentChangeSetRecordSchema.extend({ draftCount: z.number().int() });
export type ContentChangeSetSummary = z.infer<
  typeof ContentChangeSetSummarySchema
>;

export const ContentChangeSetPageSchema = paginatedResponse(
  ContentChangeSetSummarySchema,
);

export const ContentChangeSetSchema = ContentChangeSetRecordSchema.extend({
  drafts: z.array(ContentDraftSchema),
});
export type ContentChangeSet = z.infer<typeof ContentChangeSetSchema>;
