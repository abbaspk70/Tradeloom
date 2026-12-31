import { z } from 'zod';

// A screen's error in a browser, reported by the dashboard's frame (docs/design/dashboard-redesign.md
// → Gaps found in review, 4): POST /client-errors (public, rate-limited), raised as a
// `browser_error` alert. Never personal data: the message is scrubbed on both sides
// (scrubClientErrorText), the path has no query, nothing about the request or the person.

export const CLIENT_ERROR_KINDS = ['error', 'rejection', 'render'] as const;
export type ClientErrorKind = (typeof CLIENT_ERROR_KINDS)[number];

export const CLIENT_ERROR_MESSAGE_MAX = 300;

/** Path segments of letters, digits, - and _ (or a :placeholder): no room for an address or a name with spaces */
const CLIENT_ERROR_PATH = /^(\/:?[A-Za-z0-9_-]*)+$/;
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

export const ClientErrorReportSchema = z.strictObject({
  kind: z.enum(CLIENT_ERROR_KINDS),
  message: z.string().trim().min(1).max(CLIENT_ERROR_MESSAGE_MAX),
  /** The screen's address as scrubClientErrorPath leaves it (/chat/leads, /content-drafts/chat/:id) */
  path: z.string().max(200).regex(CLIENT_ERROR_PATH),
});
export type ClientErrorReport = z.infer<typeof ClientErrorReportSchema>;

/**
 * An error message with what could name a person taken out: email addresses, addresses'
 * queries and fragments (tokens, ids), long numbers (phone numbers, order numbers) and ids;
 * a web address keeps only its path (`<site>/api/chat/leads`), so the operator's alert
 * email never carries a link someone else wrote; cut to CLIENT_ERROR_MESSAGE_MAX
 */
export function scrubClientErrorText(text: string): string {
  return text
    .replace(/(https?:\/\/[^\s?#"'<>]*)[?#][^\s"'<>]*/g, '$1')
    .replace(/[a-z][a-z0-9+.-]*:\/\/[^\s/"'<>]*/gi, '<site>')
    .replace(/[^\s<>"'@,;:]+@[^\s<>"'@,;:]+/g, '<address>')
    .replace(UUID, '<id>')
    .replace(/\+?\d[\d\s-]{5,}\d/g, '<number>')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, CLIENT_ERROR_MESSAGE_MAX);
}

/**
 * A screen's path without its query or hash, ids as :id, a segment with a long number as
 * :number and any other segment the report schema would refuse (an address, encoded text)
 * as :value, so what is left always passes CLIENT_ERROR_PATH
 */
export function scrubClientErrorPath(path: string): string {
  const segments = (path.split(/[?#]/)[0] || '/')
    .split('/')
    .slice(1)
    .map((segment) => {
      const withIds = segment.replace(UUID, ':id');
      if (/\d{5,}/.test(withIds)) return ':number';
      return /^:?[A-Za-z0-9_-]*$/.test(withIds) ? withIds : ':value';
    });
  return `/${segments.join('/')}`.slice(0, 200);
}
