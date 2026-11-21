import type { FieldDefinition } from '../base.adapter';

/** The record types a Shopify reference field points to, resolved from the tenant's mapping sets. */
export interface ReferenceResources {
  /** The resource type synced to the field's metaobject definition, when exactly one is */
  metaobject?: string | null;
  /** The resource type synced to products, when exactly one is */
  product?: string | null;
}

type FieldAssist = Pick<FieldDefinition, 'transformers' | 'suggestion'>;

const TEXT = ['string', 'template', 'price'];

// The transformers that fit each Shopify type, most fitting first
const BY_TYPE: Record<string, string[]> = {
  single_line_text_field: TEXT,
  url: TEXT,
  color: TEXT,
  date: TEXT,
  date_time: TEXT,
  multi_line_text_field: ['multi_line_text', 'string', 'template'],
  rich_text_field: ['richtext'],
  number_integer: ['number', 'price'],
  number_decimal: ['number', 'price'],
  money: ['money'],
  boolean: ['boolean'],
  json: ['json'],
  file_reference: ['shopify_image_gid'],
  collection_reference: ['shopify_reference_gid'],
  metaobject_reference: ['shopify_reference_gid'],
  product_reference: ['shopify_reference_gid'],
};

const reference = (
  resourceType: string | null | undefined,
  targetType: string,
): FieldAssist => ({
  transformers: ['shopify_reference_gid'],
  suggestion: resourceType
    ? {
        transformer: 'shopify_reference_gid',
        config: { resourceType, targetType },
      }
    : undefined,
});

/**
 * The transformers fitting a Shopify field type and, when one choice is certain, the
 * transformer and config a new mapping row gets. A list type fits like its item type.
 * Unknown types get nothing, so the form offers every transformer.
 */
export function shopifyFieldAssist(
  shopifyType: string,
  resources: ReferenceResources = {},
): FieldAssist {
  const itemType = shopifyType.replace(/^list\./, '');
  // Only nodes target collections (CreateMappingSetSchema), so a collection reference is a node's
  if (itemType === 'collection_reference')
    return reference('node', 'collection');
  if (itemType === 'metaobject_reference')
    return reference(resources.metaobject, 'metaobject');
  if (itemType === 'product_reference')
    return reference(resources.product, 'product');
  const transformers = BY_TYPE[itemType];
  if (!transformers) return {};
  return { transformers, suggestion: { transformer: transformers[0] } };
}

/** The one resource type among mapping sets, or null when there are none or several. */
export function onlyResourceType(
  sets: { resourceType: string }[],
): string | null {
  const types = new Set(sets.map((set) => set.resourceType));
  return types.size === 1 ? [...types][0] : null;
}
