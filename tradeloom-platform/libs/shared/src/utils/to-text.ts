/**
 * A source value as text for a provider field or log line. Keeps what String()
 * gives for primitives and arrays of them (comma-joined), but writes objects as
 * JSON instead of "[object Object]". null and undefined become ''.
 */
export function toText(value: unknown): string {
  if (value == null) return '';
  if (typeof value === 'string') return value;
  if (
    typeof value === 'number' ||
    typeof value === 'boolean' ||
    typeof value === 'bigint'
  ) {
    return String(value);
  }
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(toText).join(',');
  return JSON.stringify(value) ?? '';
}
