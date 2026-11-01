import type { ColumnDef } from '@/components/import-export/ImportExportDrawer';
import type { Service, BulkImportServiceRow } from '@/types';

export const SERVICE_IMPORT_COLUMNS: ColumnDef[] = [
  { key: 'name', label: 'Name', required: true, group: 'Basic' },
  { key: 'serviceTemplate', label: 'Service Template', required: true, aliases: ['servicetemplate', 'service_template', 'template'], group: 'Basic' },
  { key: 'entity', label: 'Entity', required: true, aliases: ['entity', 'entityname', 'entity_name'], group: 'Basic' },
  { key: 'slug', label: 'Slug', group: 'Basic' },
  { key: 'sku', label: 'SKU', group: 'Basic' },
  { key: 'serviceVariant', label: 'Service Variant', aliases: ['servicevariant', 'service_variant', 'variantkey', 'variant_key'], group: 'Basic' },
  { key: 'price', label: 'Price', group: 'Basic' },
  { key: 'currency', label: 'Currency', group: 'Basic' },
  { key: 'entityVariant', label: 'Entity Variant', aliases: ['entityvariant', 'entity_variant'], group: 'Basic' },
  { key: 'isActive', label: 'Active', aliases: ['isactive', 'is_active', 'active'], group: 'Basic' },
  { key: 'seoTitle', label: 'SEO Title', aliases: ['seotitle', 'seo_title'], group: 'SEO' },
  { key: 'seoDescription', label: 'SEO Description', aliases: ['seodescription', 'seo_description'], group: 'SEO' },
  { key: 'image', label: 'Image', group: 'Media' },
  { key: 'icon', label: 'Icon', group: 'Media' },
];

export const SERVICE_EXPORT_COLUMNS: ColumnDef[] = [
  { key: 'name', label: 'Name', required: true, group: 'Basic' },
  { key: 'serviceTemplate', label: 'Service Template', required: true, group: 'Basic' },
  { key: 'entity', label: 'Entity', required: true, group: 'Basic' },
  { key: 'slug', label: 'Slug', group: 'Basic', defaultSelected: true },
  { key: 'sku', label: 'SKU', group: 'Basic', defaultSelected: true },
  { key: 'serviceVariant', label: 'Service Variant', group: 'Basic', defaultSelected: true },
  { key: 'entityVariant', label: 'Entity Variant', group: 'Basic', defaultSelected: true },
  { key: 'price', label: 'Price', group: 'Basic', defaultSelected: true },
  { key: 'currency', label: 'Currency', group: 'Basic', defaultSelected: true },
  { key: 'isActive', label: 'Active', group: 'Basic', defaultSelected: true },
  { key: 'seoTitle', label: 'SEO Title', group: 'SEO', defaultSelected: false },
  { key: 'seoDescription', label: 'SEO Description', group: 'SEO', defaultSelected: false },
  { key: 'image', label: 'Image', group: 'Media', defaultSelected: false },
  { key: 'icon', label: 'Icon', group: 'Media', defaultSelected: false },
];

export const SERVICE_IMPORT_TEMPLATE_ROWS: Record<string, string>[] = [
  {
    name: 'Battery Replacement iPhone 15',
    serviceTemplate: 'Battery Replacement',
    entity: 'iPhone 15',
    slug: 'battery-replacement-iphone-15',
    sku: 'SKU-001',
    serviceVariant: 'Original',
    price: '999',
    currency: 'SEK',
    entityVariant: '',
    isActive: 'true',
    seoTitle: 'Battery Replacement Service',
    seoDescription: 'Professional battery replacement for iPhone 15',
    image: '',
    icon: '',
  },
  {
    name: 'Screen Repair iPhone 15 Pro',
    serviceTemplate: 'Screen Repair',
    entity: 'iPhone 15',
    slug: 'screen-repair-iphone-15-pro',
    sku: 'SKU-002',
    serviceVariant: 'Premium',
    price: '1499',
    currency: 'SEK',
    entityVariant: 'Pro',
    isActive: 'true',
    seoTitle: 'Screen Repair Service',
    seoDescription: 'Expert screen repair for iPhone 15 Pro',
    image: '',
    icon: '',
  },
];

/** A CSV row as the bulk-import endpoint takes it. */
export function toServiceImportRow(row: Record<string, string>): BulkImportServiceRow {
  return {
    name: row.name,
    serviceTemplate: row.serviceTemplate,
    entity: row.entity,
    slug: row.slug,
    sku: row.sku,
    serviceVariant: row.serviceVariant,
    price: row.price ? parseFloat(row.price) : undefined,
    currency: row.currency,
    entityVariant: row.entityVariant,
    isActive: row.isActive
      ? row.isActive.trim().toLowerCase() === 'true' || row.isActive.trim() === '1' || row.isActive.trim().toLowerCase() === 'yes'
      : undefined,
    seoTitle: row.seoTitle,
    seoDescription: row.seoDescription,
    image: row.image,
    icon: row.icon,
  };
}

/** The label of a service's variant key in its template's variantSchema. */
export function serviceVariantLabel(service: Service): string {
  if (!service.variantKey || !service.serviceTemplate?.variantSchema) return '';
  const schema = service.serviceTemplate.variantSchema as { options?: Array<{ key: string; label?: string; active?: boolean }> };
  if (!schema.options) return service.variantKey;
  const option = schema.options.find(opt => opt.key === service.variantKey && opt.active !== false);
  return option?.label ?? service.variantKey;
}

/** One export column's value for a service. */
export function serviceExportValue(s: Service, key: string): string {
  switch (key) {
    case 'name': return s.name;
    case 'slug': return s.slug;
    case 'serviceTemplate': return s.serviceTemplate?.name ?? '';
    case 'entity': return s.entity?.name ?? '';
    case 'sku': return s.sku ?? '';
    case 'serviceVariant': return serviceVariantLabel(s);
    case 'entityVariant': return s.entityVariant?.name ?? '';
    case 'price': return s.price?.toString() ?? '';
    case 'currency': return s.currency;
    case 'isActive': return s.isActive ? 'true' : 'false';
    case 'seoTitle': return s.seoTitle ?? '';
    case 'seoDescription': return s.seoDescription ?? '';
    case 'image': return s.image ?? '';
    case 'icon': return s.icon ?? '';
    default: return '';
  }
}
