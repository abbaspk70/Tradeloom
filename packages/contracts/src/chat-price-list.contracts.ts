import { z } from 'zod';
import { WebPageUrlSchema } from './chat.contracts';
import { optionalNotNull } from './common.contracts';
import { ChatPriceListRecordSchema } from './records.generated';
import { SimpleServiceCsvProblemSchema } from './simple-service-csv';

/**
 * A chat-only shop's price list from a link (docs/design/chatbot.md L6): a CSV file in Import
 * CSV's columns that chat-service reads every night and applies as the list of the chat's
 * services (the file becomes the list).
 */

/** Google Sheets, the one address outside the shop's own websites a price list may have */
export const GOOGLE_SHEETS_ORIGIN = 'https://docs.google.com';

/**
 * A Google Sheet published to the web as CSV (File → Share → Publish to web → CSV):
 * https://docs.google.com/spreadsheets/d/e/<id>/pub?output=csv (&gid=…&single=true). The
 * sheet's own address (…/edit) needs a sign-in and gives a page, not the file.
 */
export function isPublishedSheetCsv(url: URL): boolean {
  return (
    url.origin === GOOGLE_SHEETS_ORIGIN &&
    /^\/spreadsheets\/d\/e\/[\w-]+\/pub$/.test(url.pathname) &&
    url.searchParams.get('output') === 'csv'
  );
}

/** PUT /chat/price-list: the file's address; null stops reading it (the services stay) */
export const SaveChatPriceListSchema = z.strictObject({
  url: WebPageUrlSchema.nullable(),
});
export type SaveChatPriceListDto = z.infer<typeof SaveChatPriceListSchema>;

/**
 * POST /chat/price-list/read: read the file now. `applyRemovals` applies a held read, one
 * that would remove most of the services
 */
export const ReadChatPriceListSchema = z.strictObject({
  applyRemovals: optionalNotNull(z.boolean()),
});
export type ReadChatPriceListDto = z.infer<typeof ReadChatPriceListSchema>;

/** Why the last read failed or is held */
export const ChatPriceListProblemSchema = z.discriminatedUnion('kind', [
  // The file could not be read: in words for the shop (as a web page's error)
  z.object({ kind: z.literal('read'), message: z.string() }),
  // Rows the import would refuse (the first 20, and how many in all)
  z.object({
    kind: z.literal('file'),
    count: z.number().int(),
    problems: z.array(SimpleServiceCsvProblemSchema),
  }),
  // The import refused the file (an API_ERRORS code: the plan's limit, a name twice)
  z.object({
    kind: z.literal('import'),
    code: z.string(),
    message: z.string(),
    values: z.record(z.string(), z.union([z.string(), z.number()])).optional(),
  }),
  // Held: the file would remove `removing` of the `existing` services
  z.object({
    kind: z.literal('wouldRemove'),
    removing: z.number().int(),
    existing: z.number().int(),
  }),
]);
export type ChatPriceListProblem = z.infer<typeof ChatPriceListProblemSchema>;

/** GET /chat/price-list: null while the shop has none */
export const ChatPriceListResponseSchema = ChatPriceListRecordSchema.omit({
  tenantId: true,
  failures: true,
  alerted: true,
  createdAt: true,
}).extend({ problem: ChatPriceListProblemSchema.nullable() });
export type ChatPriceListResponse = z.infer<typeof ChatPriceListResponseSchema>;
export const ChatPriceListGetResponseSchema =
  ChatPriceListResponseSchema.nullable();
