import type {
  CustomFieldChanges,
  CustomFieldScope,
  CustomFieldType,
  CustomFieldValue,
  CustomFieldValues,
} from '@tradeloom/contracts';

export interface CustomFieldDefinition {
  key: string;
  appliesTo: CustomFieldScope;
  type: CustomFieldType;
}

const fitsType: Record<CustomFieldType, (value: CustomFieldValue) => boolean> =
  {
    text: (value) => typeof value === 'string',
    number: (value) => typeof value === 'number' && Number.isFinite(value),
    boolean: (value) => typeof value === 'boolean',
    textList: (value) => Array.isArray(value),
  };

/**
 * What is wrong with changes to a record's custom field values (empty when they
 * can be stored): unknown keys, a per-repair field set on a repair type, or a value
 * of another type than its field. Null clears a field and is always allowed.
 */
export function customFieldProblems(
  definitions: CustomFieldDefinition[],
  changes: CustomFieldChanges,
  target: CustomFieldScope,
): string[] {
  const byKey = new Map(definitions.map((field) => [field.key, field]));
  return Object.entries(changes).flatMap(([key, value]) => {
    const field = byKey.get(key);
    if (!field) return [`Unknown custom field '${key}'`];
    if (target === 'serviceTemplate' && field.appliesTo === 'service') {
      return [`Custom field '${key}' is set per repair, not on repair types`];
    }
    if (value !== null && !fitsType[field.type](value)) {
      return [`Custom field '${key}' takes a ${field.type} value`];
    }
    return [];
  });
}

// A stored customFields column as a map (anything else counts as empty)
export function toCustomFieldValues(json: unknown): CustomFieldValues {
  return json !== null && typeof json === 'object' && !Array.isArray(json)
    ? (json as CustomFieldValues)
    : {};
}

const isEmpty = (value: CustomFieldValue | null): boolean =>
  value === null ||
  (typeof value === 'string' && value.trim() === '') ||
  (Array.isArray(value) && value.length === 0);

/**
 * The values after the changes: a key not in the changes is kept, null (or empty
 * text or list) removes the field, so a record only stores what is filled in.
 */
export function applyCustomFieldChanges(
  current: unknown,
  changes: CustomFieldChanges,
): CustomFieldValues {
  const values = { ...toCustomFieldValues(current) };
  for (const [key, value] of Object.entries(changes)) {
    if (value === null || isEmpty(value)) delete values[key];
    else values[key] = value;
  }
  return values;
}

/** A repair's values as it sends them: its own over its repair type's. */
export function resolveCustomFields(
  templateValues: unknown,
  serviceValues: unknown,
): CustomFieldValues {
  return {
    ...toCustomFieldValues(templateValues),
    ...toCustomFieldValues(serviceValues),
  };
}
