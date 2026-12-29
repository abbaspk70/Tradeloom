/** How a drafted field is edited: by the type of the value Claude drafted */
export type EditKind = 'text' | 'longText' | 'number' | 'boolean' | 'json';

/** One drafted field in the editor; `text` holds every kind but boolean */
export interface EditField {
  field: string;
  kind: EditKind;
  text: string;
  checked: boolean;
}

// Fields that are numbers even when the draft clears them (null)
const NUMBER_FIELDS = new Set([
  'price',
  'campaignPrice',
  'leadTimeDays',
  'durationMinutes',
  'durationMaxMinutes',
  'warrantyMonths',
]);

// Texts edited in a larger box, whatever their length
const LONG_TEXT_FIELDS = new Set(['descriptionHtml', 'shortDescription', 'seoDescription', 'description']);

function kindOf(field: string, value: unknown): EditKind {
  if (typeof value === 'boolean') return 'boolean';
  if (typeof value === 'number' || NUMBER_FIELDS.has(field)) return 'number';
  if (value !== null && typeof value === 'object') return 'json';
  if (LONG_TEXT_FIELDS.has(field) || (typeof value === 'string' && (value.length > 80 || value.includes('\n')))) {
    return 'longText';
  }
  return 'text';
}

/** A draft's changes as editor fields, in the draft's order */
export function toEditFields(changes: Record<string, unknown>): EditField[] {
  return Object.entries(changes)
    .filter(([, value]) => value !== undefined)
    .map(([field, value]) => {
      const kind = kindOf(field, value);
      return {
        field,
        kind,
        checked: value === true,
        text:
          value === null || kind === 'boolean' ? '' : kind === 'json' ? JSON.stringify(value, null, 2) : String(value),
      };
    });
}

/** A field the editor cannot read: the message key (drafts.editor) and the field */
export interface EditError {
  key: 'notNumber' | 'notJson';
  field: string;
}

/**
 * The editor's fields back as a draft's changes. An empty number clears the value
 * (null); an empty text stays empty. A field whose JSON does not parse is an error.
 */
export function fromEditFields(
  fields: EditField[],
): { changes: Record<string, unknown>; error: null } | { changes: null; error: EditError } {
  const changes: Record<string, unknown> = {};
  for (const { field, kind, text, checked } of fields) {
    switch (kind) {
      case 'boolean':
        changes[field] = checked;
        break;
      case 'number': {
        const trimmed = text.trim().replace(',', '.');
        if (trimmed === '') {
          changes[field] = null;
          break;
        }
        const number = Number(trimmed);
        if (!Number.isFinite(number)) return { changes: null, error: { key: 'notNumber', field } };
        changes[field] = number;
        break;
      }
      case 'json':
        try {
          changes[field] = text.trim() === '' ? null : (JSON.parse(text) as unknown);
        } catch {
          return { changes: null, error: { key: 'notJson', field } };
        }
        break;
      default:
        changes[field] = text;
    }
  }
  return { changes, error: null };
}
