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
  'trade_in_device_arrived',
  'trade_in_final_price_confirmed',
  'trade_in_final_price_lower',
  'trade_in_paid',
  'trade_in_returned_post',
  'trade_in_returned_pickup',
  'chat_lead_alert',
  'chat_lead_received',
  'chat_booking_confirmed',
] as const;
export const EmailKindSchema = z.enum(EMAIL_KINDS);
/** The shop's emails: sent for the shop, their texts editable in Settings → Emails */
export type EmailKind = z.infer<typeof EmailKindSchema>;

/** Tradeloom's own emails: sent as Tradeloom, in English, their texts fixed */
export const TRADELOOM_EMAIL_KINDS = [
  'password_reset',
  'team_invite',
  'signup_review_alert',
  'demo_interest_alert',
  'signup_approved',
  'signup_received',
  'email_confirm',
  'chat_usage_alert',
  'chat_weekly_summary',
  'chat_price_list_problem',
  'billing_trial_ending',
  'billing_payment_failed',
  'billing_access_ended',
  'billing_pack_bought',
  'billing_price_change',
] as const;
export type TradeloomEmailKind = (typeof TRADELOOM_EMAIL_KINDS)[number];
/** Every email notification-service sends */
export type SentEmailKind = EmailKind | TradeloomEmailKind;
export const isTradeloomEmail = (kind: string): kind is TradeloomEmailKind =>
  (TRADELOOM_EMAIL_KINDS as readonly string[]).includes(kind);

export const EMAIL_KIND_LABELS: Record<EmailKind, string> = {
  trade_in_request_received: 'Confirmation to the customer',
  trade_in_request_alert: 'Alert to the shop',
  trade_in_device_arrived: 'Device arrived',
  trade_in_final_price_confirmed: 'Final price as offered',
  trade_in_final_price_lower: 'Final price lower than offered',
  trade_in_paid: 'Paid',
  trade_in_returned_post: 'Returned by post',
  trade_in_returned_pickup: 'Ready to collect in the shop',
  chat_lead_alert: 'Chat: a visitor asked to be contacted',
  chat_lead_received: 'Chat: confirmation to the visitor',
  chat_booking_confirmed: 'Chat: booking confirmed',
};

const TRADE_IN_REQUEST_PLACEHOLDERS = {
  number: 'The request number, e.g. 1001',
  devices: 'One line per device: name, storage and offer',
  device_names: 'The devices by name, e.g. "iPhone 13 och iPhone 14"',
  device_count: 'The number of devices, e.g. "2 enheter"',
  offer_total: "The offer for all devices, in the shop's currency",
  payout_method: 'How the customer wants to be paid, e.g. Swish',
  shop_name: "The shop's name (business profile)",
};

const CUSTOMER_PLACEHOLDERS = {
  first_name: "The customer's first name",
  customer_name: "The customer's full name",
  ...TRADE_IN_REQUEST_PLACEHOLDERS,
};

const FINAL_TOTAL = {
  final_total: 'The final price for all devices, after the check',
};

/** Each kind's placeholders, written `{name}` in a text, with what they become */
export const EMAIL_PLACEHOLDERS: Record<EmailKind, Record<string, string>> = {
  trade_in_request_received: CUSTOMER_PLACEHOLDERS,
  trade_in_request_alert: {
    ...TRADE_IN_REQUEST_PLACEHOLDERS,
    request_link: 'The link to the trade-in requests in Tradeloom',
  },
  trade_in_device_arrived: CUSTOMER_PLACEHOLDERS,
  trade_in_final_price_confirmed: { ...CUSTOMER_PLACEHOLDERS, ...FINAL_TOTAL },
  trade_in_final_price_lower: {
    ...CUSTOMER_PLACEHOLDERS,
    ...FINAL_TOTAL,
    price_changes: 'One line per device: name, storage, offer → final price',
    customer_note:
      'The request\'s "Note to the customer"; nothing when it is empty',
  },
  trade_in_paid: {
    ...CUSTOMER_PLACEHOLDERS,
    ...FINAL_TOTAL,
    payout_info:
      'A sentence on when the money arrives: bank transfer 1–2 banking days, store credit a separate email; nothing for Swish',
  },
  trade_in_returned_post: CUSTOMER_PLACEHOLDERS,
  trade_in_returned_pickup: {
    ...CUSTOMER_PLACEHOLDERS,
    shop_address:
      "The shop's first active location: name, street, postal code and city",
  },
  chat_lead_alert: {
    lead_name: "The visitor's name",
    lead_contact: 'The email address and/or phone number they gave',
    question:
      'What they want help with, with the time that suits them and the location they chose',
    conversation: 'The conversation with the chat so far, one line per message',
    lead_link: 'The link to the lead in Tradeloom',
    shop_name: "The shop's name (business profile)",
  },
  // Nothing the visitor typed: anyone can enter someone else's address in the form
  chat_lead_received: {
    shop_name: "The shop's name (business profile)",
  },
  // The shop's words only, as above: the visitor's name or question are not in it
  chat_booking_confirmed: {
    booked_time: 'The time you agreed, as you wrote it in Confirm booking',
    shop_note: 'Your note to the visitor; nothing when it is empty',
    shop_address:
      "The booking's location (else the shop's first active one): name, street, postal code and city",
    shop_name: "The shop's name (business profile)",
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
