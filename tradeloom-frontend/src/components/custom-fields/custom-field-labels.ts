import type { CustomFieldScope, CustomFieldType } from '@/types';

export const CUSTOM_FIELD_TYPE_LABELS: Record<CustomFieldType, string> = {
  text: 'Text',
  number: 'Number',
  boolean: 'Yes / no',
  textList: 'List of texts',
};

export const CUSTOM_FIELD_SCOPE_LABELS: Record<CustomFieldScope, string> = {
  serviceTemplate: 'Service templates (each service can override)',
  service: 'Services only',
};

// A key from a label: "Vad ingår" → "vad_ingar"
export function toCustomFieldKey(label: string): string {
  return label
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^[^a-z]+|_+$/g, '')
    .slice(0, 50);
}
