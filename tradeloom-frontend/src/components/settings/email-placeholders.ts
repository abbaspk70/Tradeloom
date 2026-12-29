import type { EmailKind } from '@tradeloom/contracts';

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
