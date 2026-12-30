import { z } from 'zod';
import { CONTRACT_MESSAGES } from './contract-messages.contracts';
import {
  ChatChangeSetRecordSchema,
  ChatDraftRecordSchema,
  ContentChangeSetStatusValues,
} from './records.generated';
import { PageQuerySchema, paginatedResponse } from './common.contracts';
import {
  SaveChatQuestionSchema,
  SaveChatSimpleServiceSchema,
  WebPageUrlSchema,
} from './chat.contracts';

// The bot's questions and answers, a chat-only shop's own services and the web pages it
// reads, drafted by an API client (the content agent) and saved only when an admin approves
// the set (docs/design/content-agent.md, design 2f). A draft carries the whole question or
// service, as the Chat screen saves it; a web page is added, ticked or unticked, or removed.

export const CreateChatQuestionDraftSchema = z.strictObject({
  action: z.literal('createQuestion'),
  ...SaveChatQuestionSchema.shape,
});
export const UpdateChatQuestionDraftSchema = z.strictObject({
  action: z.literal('updateQuestion'),
  questionId: z.uuid(),
  ...SaveChatQuestionSchema.shape,
});
export const DeleteChatQuestionDraftSchema = z.strictObject({
  action: z.literal('deleteQuestion'),
  questionId: z.uuid(),
});
export const CreateChatServiceDraftSchema = z.strictObject({
  action: z.literal('createService'),
  service: SaveChatSimpleServiceSchema,
});
export const UpdateChatServiceDraftSchema = z.strictObject({
  action: z.literal('updateService'),
  serviceId: z.uuid(),
  service: SaveChatSimpleServiceSchema,
});
export const DeleteChatServiceDraftSchema = z.strictObject({
  action: z.literal('deleteService'),
  serviceId: z.uuid(),
});

export const AddChatWebPageDraftSchema = z.strictObject({
  action: z.literal('addWebPage'),
  url: WebPageUrlSchema,
});
export const UpdateChatWebPageDraftSchema = z.strictObject({
  action: z.literal('updateWebPage'),
  pageId: z.uuid(),
  // Ticked: the bot reads it; unticked: kept in the list, out of the bot's knowledge
  included: z.boolean(),
});
export const DeleteChatWebPageDraftSchema = z.strictObject({
  action: z.literal('deleteWebPage'),
  pageId: z.uuid(),
});

export const ChatDraftInputSchema = z.discriminatedUnion('action', [
  CreateChatQuestionDraftSchema,
  UpdateChatQuestionDraftSchema,
  DeleteChatQuestionDraftSchema,
  CreateChatServiceDraftSchema,
  UpdateChatServiceDraftSchema,
  DeleteChatServiceDraftSchema,
  AddChatWebPageDraftSchema,
  UpdateChatWebPageDraftSchema,
  DeleteChatWebPageDraftSchema,
]);
export type ChatDraftInput = z.infer<typeof ChatDraftInputSchema>;

/** A web page's address as the list keeps it: without its #part */
export function chatPageAddress(url: string): string {
  const parsed = new URL(url);
  parsed.hash = '';
  return parsed.toString();
}

/** Text compared ignoring case and spacing (a question's or service's sameness) */
export const sameChatText = (text: string) =>
  text.trim().replace(/\s+/g, ' ').toLowerCase();

/**
 * The record a draft replaces in its set: the question or service, or for a new one its
 * text or name, so drafting the same new question again replaces the draft
 */
export function chatDraftTarget(draft: ChatDraftInput): string {
  switch (draft.action) {
    case 'createQuestion':
      return `new:${sameChatText(draft.question)}`;
    case 'createService':
      return `new:${sameChatText(draft.service.name)}`;
    case 'updateQuestion':
    case 'deleteQuestion':
      return draft.questionId;
    case 'updateService':
    case 'deleteService':
      return draft.serviceId;
    case 'addWebPage':
      return `new:${chatPageAddress(draft.url)}`;
    case 'updateWebPage':
    case 'deleteWebPage':
      return draft.pageId;
  }
}

/** A question when drafted (an update's or removal's `before`) */
export const ChatQuestionFieldsSchema = z.object({
  question: z.string(),
  answer: z.string(),
});
export type ChatQuestionFields = z.infer<typeof ChatQuestionFieldsSchema>;

/** A service when drafted (an update's or removal's `before`) */
export const ChatServiceFieldsSchema = z.object({
  name: z.string(),
  category: z.string().nullable(),
  price: z.number().nullable(),
  priceIsFrom: z.boolean(),
  priceTo: z.number().nullable(),
  duration: z.string().nullable(),
  description: z.string().nullable(),
  link: z.string().nullable(),
  bookingLink: z.string().nullable(),
});
export type ChatServiceFields = z.infer<typeof ChatServiceFieldsSchema>;

/** A web page when drafted (a change's or removal's `before`) */
export const ChatWebPageFieldsSchema = z.object({
  url: z.string(),
  included: z.boolean(),
});
export type ChatWebPageFields = z.infer<typeof ChatWebPageFieldsSchema>;

export const ChatDraftBeforeSchema = z
  .union([
    ChatQuestionFieldsSchema,
    ChatServiceFieldsSchema,
    ChatWebPageFieldsSchema,
  ])
  .nullable();

export const CHAT_DRAFTS_PER_REQUEST = 100;

// POST /chat-drafts: a new change set (title and summary), or more drafts for a pending
// one (changeSetId; a title or summary given replaces the set's). A draft for a question,
// service or page the set has (same action) replaces it
export const CreateChatDraftsSchema = z
  .strictObject({
    changeSetId: z.guid().optional(),
    title: z.string().trim().min(1).max(200).optional(),
    summary: z.string().trim().min(1).max(10_000).optional(),
    drafts: z.array(ChatDraftInputSchema).min(1).max(CHAT_DRAFTS_PER_REQUEST),
  })
  .refine((body) => body.changeSetId || (body.title && body.summary), {
    message: CONTRACT_MESSAGES.changeSetNeedsTitle,
  });
export type CreateChatDraftsDto = z.infer<typeof CreateChatDraftsSchema>;

export const ChatChangeSetQuerySchema = PageQuerySchema.extend({
  status: z.enum(ContentChangeSetStatusValues).optional(),
});
export type ChatChangeSetQuery = z.infer<typeof ChatChangeSetQuerySchema>;

export const ApproveChatChangeSetSchema = z.strictObject({
  // Drafts the approver leaves out
  excludeDraftIds: z.array(z.guid()).max(CHAT_DRAFTS_PER_REQUEST).default([]),
  // The set's updatedAt as the approver saw it: drafts added or replaced since make
  // the approval a 409
  seenUpdatedAt: z.iso.datetime(),
});
export type ApproveChatChangeSetDto = z.infer<
  typeof ApproveChatChangeSetSchema
>;

// ==================== Responses ====================

const ChatFieldValueSchema = z
  .union([z.string(), z.number(), z.boolean()])
  .nullable();

/** A draft as shown: each field now → drafted; a new record has nothing before, a removal nothing after */
export const ChatDraftViewSchema = z.object({
  kind: z.enum(['question', 'service', 'webPage']),
  /** The question, the service's name or the page's address (as drafted; a removal's as it was) */
  name: z.string(),
  fields: z.array(
    z.object({
      field: z.string(),
      before: ChatFieldValueSchema,
      after: ChatFieldValueSchema,
    }),
  ),
  /** The question, service or page changed or went after drafting: approving skips the draft as stale */
  changedSince: z.boolean(),
});
export type ChatDraftView = z.infer<typeof ChatDraftViewSchema>;

export const ChatDraftSchema = ChatDraftRecordSchema.extend({
  before: ChatDraftBeforeSchema,
  payload: ChatDraftInputSchema,
  view: ChatDraftViewSchema,
});
export type ChatDraft = z.infer<typeof ChatDraftSchema>;

export const ChatChangeSetSummarySchema = ChatChangeSetRecordSchema.extend({
  draftCount: z.number().int(),
});
export type ChatChangeSetSummary = z.infer<typeof ChatChangeSetSummarySchema>;

export const ChatChangeSetPageSchema = paginatedResponse(
  ChatChangeSetSummarySchema,
);

export const ChatChangeSetSchema = ChatChangeSetRecordSchema.extend({
  drafts: z.array(ChatDraftSchema),
});
export type ChatChangeSet = z.infer<typeof ChatChangeSetSchema>;
