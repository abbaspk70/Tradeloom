import { z } from 'zod';
import { placeholdersIn } from './placeholders';
import { EmailMessageRecordSchema } from './records.generated';

// Conventions: see auth.contracts.ts.

// The emails sent about a record (docs/design/emails.md): kind, status and time, for
// the record's window. The records that have emails:
export const EMAIL_REF_TYPES = ['trade_in_request'] as const;

// GET /emails?resourceType=&resourceId=
export const EmailListQuerySchema = z.object({
  resourceType: z.enum(EMAIL_REF_TYPES),
  resourceId: z.guid(),
});
export type EmailListQuery = z.infer<typeof EmailListQuerySchema>;

export const EmailMessageSchema = EmailMessageRecordSchema.pick({
  id: true,
  kind: true,
  status: true,
  error: true,
  sentAt: true,
  createdAt: true,
});
export type EmailMessage = z.infer<typeof EmailMessageSchema>;
export const EmailMessageListSchema = z.array(EmailMessageSchema);

// The emails notification-service sends (docs/design/emails.md). Each kind has its own
// data type in @app/shared (`EmailData`) and its own placeholders below.
export const EMAIL_KINDS = [
  'trade_in_request_received',
  'trade_in_request_alert',
] as const;
export const EmailKindSchema = z.enum(EMAIL_KINDS);
export type EmailKind = z.infer<typeof EmailKindSchema>;

export const EMAIL_KIND_LABELS: Record<EmailKind, string> = {
  trade_in_request_received: 'Confirmation to the customer',
  trade_in_request_alert: 'Alert to the shop',
};

const TRADE_IN_REQUEST_PLACEHOLDERS = {
  number: 'The request number, e.g. 1001',
  devices: 'One line per device: name, storage and offer',
  device_count: 'The number of devices, e.g. "2 enheter"',
  offer_total: "The offer for all devices, in the shop's currency",
  payout_method: 'How the customer wants to be paid, e.g. Swish',
  shop_name: "The shop's name (business profile)",
};

/** Each kind's placeholders, written `{name}` in a text, with what they become */
export const EMAIL_PLACEHOLDERS: Record<EmailKind, Record<string, string>> = {
  trade_in_request_received: {
    first_name: "The customer's first name",
    customer_name: "The customer's full name",
    ...TRADE_IN_REQUEST_PLACEHOLDERS,
  },
  trade_in_request_alert: {
    ...TRADE_IN_REQUEST_PLACEHOLDERS,
    request_link: 'The link to the trade-in requests in Tradeloom',
  },
};

/** The placeholders in a text that its kind does not have, once each */
export function unknownPlaceholders(kind: EmailKind, text: string): string[] {
  const known = EMAIL_PLACEHOLDERS[kind];
  return placeholdersIn(text).filter((name) => !Object.hasOwn(known, name));
}

export const EMAIL_SUBJECT_MAX_LENGTH = 200;
export const EMAIL_BODY_MAX_LENGTH = 10_000;

// PUT /email-templates/:kind and POST /email-templates/:kind/preview. The body is plain
// text: a blank line starts a paragraph, "## " a heading, "1. " lines a numbered list,
// a paragraph in **…** is bold, links are found on their own (docs/design/emails.md).
export const SaveEmailTemplateSchema = z.strictObject({
  subject: z.string().trim().min(1).max(EMAIL_SUBJECT_MAX_LENGTH),
  body: z.string().trim().min(1).max(EMAIL_BODY_MAX_LENGTH),
});
export type SaveEmailTemplateDto = z.infer<typeof SaveEmailTemplateSchema>;

/** A kind's text: the shop's own, or Tradeloom's default (`isDefault`, `updatedAt` null) */
export const EmailTemplateSchema = z.object({
  kind: EmailKindSchema,
  subject: z.string(),
  body: z.string(),
  isDefault: z.boolean(),
  updatedAt: z.string().nullable(),
});
export type EmailTemplate = z.infer<typeof EmailTemplateSchema>;
export const EmailTemplateListSchema = z.array(EmailTemplateSchema);

/** An email as it is sent, with example data: subject, HTML and plain text */
export const EmailPreviewSchema = z.object({
  subject: z.string(),
  html: z.string(),
  text: z.string(),
});
export type EmailPreview = z.infer<typeof EmailPreviewSchema>;
