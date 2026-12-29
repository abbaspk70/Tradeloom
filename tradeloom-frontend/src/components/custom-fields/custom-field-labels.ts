import { useTranslations } from 'use-intl';
import type { CustomFieldScope, CustomFieldType } from '@/types';

export const CUSTOM_FIELD_TYPES: CustomFieldType[] = ['text', 'number', 'boolean', 'textList'];
export const CUSTOM_FIELD_SCOPES: CustomFieldScope[] = ['serviceTemplate', 'service'];

/** A custom field's type and where it is set, in the reader's language */
export function useCustomFieldLabels() {
  const t = useTranslations('customFields');
  return {
    typeLabel: (type: CustomFieldType) => t(`types.${type}`),
    scopeLabel: (scope: CustomFieldScope) => t(`scopes.${scope}`),
  };
}

// A key from a label: "Vad ingår" → "vad_ingar"
export function toCustomFieldKey(label: string): string {
  return label
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^[^a-z]+|_+$/g, '')
    .slice(0, 50);
}
