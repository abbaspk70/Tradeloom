import { SaveEmailTemplateSchema, unknownPlaceholders, type EmailKind } from '@tradeloom/contracts';
import { z } from 'zod';
import { addContractIssues } from '@/lib/form-contract';

// The email texts' placeholders are named in @tradeloom/contracts (EMAIL_PLACEHOLDERS: the
// server checks a text against them); what each becomes is the message
// settings.emails.placeholderText.<name>. A name that means something else in one kind
// has its own message there (placeholderOverride.<kind>.<name>).
const OVERRIDES: Partial<Record<EmailKind, readonly string[]>> = {
  chat_booking_confirmed: ['shop_address'],
};

type PlaceholderMessage = `placeholderText.${string}` | `placeholderOverride.${string}.${string}`;

/** The message key (under settings.emails) saying what a placeholder of this kind becomes */
export function placeholderMessage(kind: EmailKind, name: string): PlaceholderMessage {
  return OVERRIDES[kind]?.includes(name) ? `placeholderOverride.${kind}.${name}` : `placeholderText.${name}`;
}

// Settings → Emails on the form pattern: the subject and text checked by the contract the gateway
// checks, and first that every placeholder is one this email has (the server refuses others too)

const emailFields = z.object({ subject: z.string(), body: z.string() });
export type EmailForm = z.infer<typeof emailFields>;

/** The form's check for one email; `unknownText` words the placeholders it lacks */
export function emailFormSchema(kind: EmailKind, unknownText: (names: string) => string) {
  return emailFields.superRefine((form, ctx) => {
    for (const field of ['subject', 'body'] as const) {
      const unknown = unknownPlaceholders(kind, form[field]);
      if (unknown.length) ctx.addIssue({ code: 'custom', path: [field], message: unknownText(unknown.map((name) => `{${name}}`).join(', ')) });
    }
    addContractIssues(SaveEmailTemplateSchema, form, ctx);
  });
}

/** The text with `{name}` in place of the selection, and where the cursor goes after it */
export function insertPlaceholder(text: string, start: number, end: number, name: string) {
  const placeholder = `{${name}}`;
  return { text: text.slice(0, start) + placeholder + text.slice(end), cursor: start + placeholder.length };
}
