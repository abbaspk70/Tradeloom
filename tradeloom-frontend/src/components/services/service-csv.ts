import type { ColumnDef } from '@/components/import-export/ImportExportDrawer';
import type { Service, BulkImportServiceRow, CustomField, PartAvailability } from '@/types';
import {
  customFieldColumnKey,
  formatCustomFieldCell,
  parseCustomFieldCell,
} from '@/components/custom-fields/custom-field-values';
// '-' clears SKU, price, entity variant, times, campaign, SEO texts and custom fields;
// name, type, entity, option, slug, availability, Starting Price and Active a service always has
import { CLEAR_CELL, clearable, optionalBoolean } from '@/components/import-export/cells';

const PART_AVAILABILITIES: PartAvailability[] = ['in_stock', 'order', 'unavailable'];

const text = (value: string | undefined) => value;

// Empty cells are not provided (the stored value stays); anything unreadable stops the
// import with the row and column, instead of being dropped or sent as a clear
function optionalInt(value: string | undefined, column: string, rowNumber: number): number | undefined {
  const text = value?.trim();
  if (!text) return undefined;
  if (!/^\d+$/.test(text)) throw new Error(`Row ${rowNumber}: ${column} "${text}" is not a whole number`);
  return Number(text);
}

function optionalAvailability(value: string | undefined, rowNumber: number): PartAvailability | undefined {
  const text = value?.trim().toLowerCase();
  if (!text) return undefined;
  const availability = PART_AVAILABILITIES.find((a) => a === text);
  if (!availability) {
    throw new Error(`Row ${rowNumber}: availability "${value}" must be one of ${PART_AVAILABILITIES.join(', ')}`);
  }
  return availability;
}

function optionalPrice(value: string | undefined, column: string, rowNumber: number): number | undefined {
  const text = value?.trim();
  if (!text) return undefined;
  const price = Number(text.replace(',', '.'));
  if (!Number.isFinite(price) || price < 0) throw new Error(`Row ${rowNumber}: ${column} "${text}" is not a price`);
  return price;
}


// "2026-12-01", "2026-12-01 08:00" (local time) or ISO 8601
function optionalDate(value: string | undefined, column: string, rowNumber: number): string | undefined {
  const text = value?.trim();
  if (!text) return undefined;
  const date = new Date(/^\d{4}-\d{2}-\d{2}$/.test(text) ? `${text}T00:00` : text.replace(' ', 'T'));
  if (Number.isNaN(date.getTime())) throw new Error(`Row ${rowNumber}: ${column} "${text}" is not a date`);
  return date.toISOString();
}

// The id the export writes: a row with one updates that service, even after its slug changed
function optionalId(value: string | undefined, rowNumber: number): string | undefined {
  const text = value?.trim();
  if (!text) return undefined;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(text)) {
    throw new Error(`Row ${rowNumber}: ID "${text}" is not a service id`);
  }
  return text;
}

// Service Template, Entity and Entity Variant take the id, the key or slug, or the name
export const SERVICE_IMPORT_COLUMNS: ColumnDef[] = [
  { key: 'id', label: 'ID', aliases: ['service_id', 'serviceid'], group: 'Basic' },
  { key: 'name', label: 'Name', required: true, group: 'Basic' },
  { key: 'serviceTemplate', label: 'Service Template', required: true, aliases: ['servicetemplate', 'service_template', 'template'], group: 'Basic' },
  { key: 'entity', label: 'Entity', required: true, aliases: ['entity', 'entityname', 'entity_name'], group: 'Basic' },
  { key: 'slug', label: 'Slug', group: 'Basic' },
  { key: 'sku', label: 'SKU', group: 'Basic' },
  { key: 'serviceVariant', label: 'Service Variant', aliases: ['servicevariant', 'service_variant', 'variantkey', 'variant_key'], group: 'Basic' },
  { key: 'price', label: 'Price', group: 'Basic' },
  { key: 'priceIsFrom', label: 'Starting Price', aliases: ['priceisfrom', 'price_is_from', 'starting_price'], group: 'Basic' },
  { key: 'entityVariant', label: 'Entity Variant', aliases: ['entityvariant', 'entity_variant'], group: 'Basic' },
  { key: 'isActive', label: 'Active', aliases: ['isactive', 'is_active', 'active'], group: 'Basic' },
  { key: 'availability', label: 'Availability', aliases: ['availability', 'part_availability'], group: 'Repair details' },
  { key: 'leadTimeDays', label: 'Lead Time (days)', aliases: ['leadtimedays', 'lead_time_days', 'leadtime'], group: 'Repair details' },
  { key: 'durationMinutes', label: 'Repair Time (minutes)', aliases: ['durationminutes', 'duration_minutes', 'repairtime'], group: 'Repair details' },
  { key: 'durationMaxMinutes', label: 'Repair Time Up To (minutes)', aliases: ['durationmaxminutes', 'duration_max_minutes', 'repairtimemax'], group: 'Repair details' },
  { key: 'campaignPrice', label: 'Campaign Price', aliases: ['campaignprice', 'campaign_price'], group: 'Campaign' },
  { key: 'campaignStartsAt', label: 'Campaign Start', aliases: ['campaignstartsat', 'campaign_start', 'campaignstart'], group: 'Campaign' },
  { key: 'campaignEndsAt', label: 'Campaign End', aliases: ['campaignendsat', 'campaign_end', 'campaignend'], group: 'Campaign' },
  { key: 'seoTitle', label: 'SEO Title', aliases: ['seotitle', 'seo_title'], group: 'SEO' },
  { key: 'seoDescription', label: 'SEO Description', aliases: ['seodescription', 'seo_description'], group: 'SEO' },
  { key: 'descriptionHtml', label: 'Description', aliases: ['description', 'descriptionhtml', 'description_html'], group: 'Texts' },
];

export const SERVICE_EXPORT_COLUMNS: ColumnDef[] = [
  { key: 'id', label: 'ID', group: 'Basic', defaultSelected: true },
  { key: 'name', label: 'Name', required: true, group: 'Basic' },
  { key: 'serviceTemplate', label: 'Service Template', required: true, group: 'Basic' },
  { key: 'entity', label: 'Entity', required: true, group: 'Basic' },
  { key: 'slug', label: 'Slug', group: 'Basic', defaultSelected: true },
  { key: 'sku', label: 'SKU', group: 'Basic', defaultSelected: true },
  { key: 'serviceVariant', label: 'Service Variant', group: 'Basic', defaultSelected: true },
  { key: 'entityVariant', label: 'Entity Variant', group: 'Basic', defaultSelected: true },
  { key: 'price', label: 'Price', group: 'Basic', defaultSelected: true },
  { key: 'priceIsFrom', label: 'Starting Price', group: 'Basic', defaultSelected: false },
  { key: 'isActive', label: 'Active', group: 'Basic', defaultSelected: true },
  { key: 'availability', label: 'Availability', group: 'Repair details', defaultSelected: true },
  { key: 'leadTimeDays', label: 'Lead Time (days)', group: 'Repair details', defaultSelected: true },
  { key: 'durationMinutes', label: 'Repair Time (minutes)', group: 'Repair details', defaultSelected: false },
  { key: 'durationMaxMinutes', label: 'Repair Time Up To (minutes)', group: 'Repair details', defaultSelected: false },
  { key: 'campaignPrice', label: 'Campaign Price', group: 'Campaign', defaultSelected: false },
  { key: 'campaignStartsAt', label: 'Campaign Start', group: 'Campaign', defaultSelected: false },
  { key: 'campaignEndsAt', label: 'Campaign End', group: 'Campaign', defaultSelected: false },
  { key: 'seoTitle', label: 'SEO Title', group: 'SEO', defaultSelected: false },
  { key: 'seoDescription', label: 'SEO Description', group: 'SEO', defaultSelected: false },
  { key: 'descriptionHtml', label: 'Description', group: 'Texts', defaultSelected: false },
];

/** One column per custom field, after the fixed ones (import and export). */
export function customFieldColumns(fields: CustomField[]): ColumnDef[] {
  return fields.map((field) => ({
    key: customFieldColumnKey(field),
    label: field.label,
    group: 'Custom fields',
    defaultSelected: true,
  }));
}

// A service's custom field cells; an empty cell keeps the stored value, like the other columns
function customFieldCells(row: Record<string, string>, fields: CustomField[], rowNumber: number) {
  const values = fields.flatMap((field) => {
    const cell = row[customFieldColumnKey(field)];
    if (!cell) return [];
    if (cell.trim() === CLEAR_CELL) return [[field.key, null] as const];
    try {
      return [[field.key, parseCustomFieldCell(field, cell)] as const];
    } catch (err) {
      throw new Error(`Row ${rowNumber}: ${err instanceof Error ? err.message : 'unreadable cell'}`);
    }
  });
  return values.length > 0 ? Object.fromEntries(values) : undefined;
}

export const SERVICE_IMPORT_TEMPLATE_ROWS: Record<string, string>[] = [
  {
    name: 'Battery Replacement iPhone 15',
    serviceTemplate: 'Battery Replacement',
    entity: 'iPhone 15',
    slug: 'battery-replacement-iphone-15',
    sku: 'SKU-001',
    serviceVariant: 'Original',
    price: '999',
    entityVariant: '',
    isActive: 'true',
    seoTitle: 'Battery Replacement Service',
    seoDescription: 'Professional battery replacement for iPhone 15',
  },
  {
    name: 'Screen Repair iPhone 15 Pro',
    serviceTemplate: 'Screen Repair',
    entity: 'iPhone 15',
    slug: 'screen-repair-iphone-15-pro',
    sku: 'SKU-002',
    serviceVariant: 'Premium',
    price: '1499',
    entityVariant: 'Pro',
    isActive: 'true',
    seoTitle: 'Screen Repair Service',
    seoDescription: 'Expert screen repair for iPhone 15 Pro',
  },
];

/** A CSV row as the bulk-import endpoint takes it. */
export function toServiceImportRow(
  row: Record<string, string>,
  index: number,
  customFields: CustomField[] = [],
): BulkImportServiceRow {
  // Row 1 is the header
  const rowNumber = index + 2;
  return {
    id: optionalId(row.id, rowNumber),
    name: row.name,
    serviceTemplate: row.serviceTemplate,
    entity: row.entity,
    slug: row.slug,
    sku: clearable(row.sku, text),
    serviceVariant: row.serviceVariant,
    price: clearable(row.price, (v) => optionalPrice(v, 'Price', rowNumber)),
    priceIsFrom: optionalBoolean(row.priceIsFrom, 'Starting Price', rowNumber),
    entityVariant: clearable(row.entityVariant, text),
    isActive: optionalBoolean(row.isActive, 'Active', rowNumber),
    availability: optionalAvailability(row.availability, rowNumber),
    leadTimeDays: clearable(row.leadTimeDays, (v) => optionalInt(v, 'Lead Time (days)', rowNumber)),
    durationMinutes: clearable(row.durationMinutes, (v) => optionalInt(v, 'Repair Time (minutes)', rowNumber)),
    durationMaxMinutes: clearable(row.durationMaxMinutes, (v) => optionalInt(v, 'Repair Time Up To (minutes)', rowNumber)),
    campaignPrice: clearable(row.campaignPrice, (v) => optionalPrice(v, 'Campaign Price', rowNumber)),
    campaignStartsAt: clearable(row.campaignStartsAt, (v) => optionalDate(v, 'Campaign Start', rowNumber)),
    campaignEndsAt: clearable(row.campaignEndsAt, (v) => optionalDate(v, 'Campaign End', rowNumber)),
    customFields: customFieldCells(row, customFields, rowNumber),
    seoTitle: clearable(row.seoTitle, text),
    seoDescription: clearable(row.seoDescription, text),
    descriptionHtml: clearable(row.descriptionHtml, text),
  };
}

/** The name of a service's option ('' for the unnamed option of a type without options). */
export function serviceVariantLabel(service: Service): string {
  return service.serviceOption?.label ?? '';
}

/** One export column's value for a service. */
export function serviceExportValue(s: Service, key: string): string {
  // The service's own values (a template's value is exported with the template)
  if (key.startsWith('custom.')) return formatCustomFieldCell(s.customFields[key.slice('custom.'.length)]);
  switch (key) {
    case 'id': return s.id;
    case 'name': return s.name;
    case 'slug': return s.slug;
    case 'serviceTemplate': return s.serviceTemplate?.name ?? '';
    case 'entity': return s.entity?.name ?? '';
    case 'sku': return s.sku ?? '';
    case 'serviceVariant': return serviceVariantLabel(s);
    case 'entityVariant': return s.entityVariant?.name ?? '';
    case 'price': return s.price?.toString() ?? '';
    case 'priceIsFrom': return s.priceIsFrom ? 'true' : 'false';
    case 'isActive': return s.isActive ? 'true' : 'false';
    case 'availability': return s.availability;
    case 'leadTimeDays': return s.leadTimeDays?.toString() ?? '';
    case 'durationMinutes': return s.durationMinutes?.toString() ?? '';
    case 'durationMaxMinutes': return s.durationMaxMinutes?.toString() ?? '';
    case 'campaignPrice': return s.campaignPrice ?? '';
    case 'campaignStartsAt': return s.campaignStartsAt ?? '';
    case 'campaignEndsAt': return s.campaignEndsAt ?? '';
    case 'seoTitle': return s.seoTitle ?? '';
    case 'seoDescription': return s.seoDescription ?? '';
    case 'descriptionHtml': return s.descriptionHtml ?? '';
    default: return '';
  }
}
