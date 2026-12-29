'use client';

import { useTranslations } from 'use-intl';

// A Shopify collection condition: the product field it looks at and how it compares
export const RULE_COLUMNS = ['tag', 'title', 'product_type', 'vendor', 'variant_title'] as const;
export const RULE_RELATIONS = ['equals', 'not_equals', 'starts_with', 'ends_with', 'contains', 'not_contains'] as const;

// The record fields a rule by type may fill a condition from, per kind of record
export const RULE_SOURCE_FIELDS: Record<string, readonly string[]> = {
  entity: ['name', 'slug', 'image', 'parent.name', 'parent.slug', 'entityType.key', 'entityType.label'],
  node: [
    'name',
    'slug',
    'title',
    'shortDescription',
    'seoTitle',
    'seoDescription',
    'image',
    'imageAltText',
    'entity.name',
    'entity.slug',
    'nodeType.key',
    'nodeType.label',
    'parent.name',
    'parent.slug',
  ],
  service: ['name', 'slug', 'price', 'entity.name', 'entity.slug', 'serviceTemplate.key', 'serviceTemplate.name'],
};

/** The rule forms' words in the reader's language; a value the messages lack is shown as it is */
export function useRuleWords() {
  const t = useTranslations('integrationStore.rules');
  const word = (key: string) => (t.has(key as never) ? t(key as never) : null);
  return {
    column: (key: string) => word(`column.${key}`) ?? key,
    relation: (key: string) => word(`relation.${key}`) ?? key,
    policy: (key: string) => word(`policy.${key}`) ?? key,
    // Message keys cannot hold a dot: `parent.name` is `parent_name`
    sourceField: (key: string) => word(`sourceField.${key.replace('.', '_')}`) ?? key,
  };
}
