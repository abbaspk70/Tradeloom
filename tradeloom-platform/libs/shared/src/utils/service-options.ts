import type { Prisma } from '@prisma/client';
import { withCurrentPrice } from './campaign';

// A service type's options (a repair's part types) as sync data uses them. Options are
// rows since 2026-11-03 (docs/design/service-model.md); sync data still sends them in
// the shape of the old variantSchema JSON, so store mappings and themes see no change.

export interface ServiceOptionFields {
  key: string | null;
  label: string | null;
  position: number;
  isActive: boolean;
  warrantyMonths: number | null;
  durationMinutes: number | null;
  durationMaxMinutes: number | null;
  description: string | null;
}

// Include as `options: serviceOptionsArgs` on a template read: sync order
export const serviceOptionsArgs = {
  orderBy: [{ position: 'desc' }, { id: 'asc' }],
} satisfies Prisma.ServiceTemplate$optionsArgs;

/** A type with only its unnamed option has no options to choose from. */
export const hasNamedOptions = (options: { label: string | null }[]): boolean =>
  options.some((option) => option.label != null);

/**
 * The options as sync data's `serviceTemplate.variantSchema`: null while the type has
 * only its unnamed option, as the column was for types without variants.
 */
export function optionsAsVariantSchema(
  optionsLabel: string | null,
  options: ServiceOptionFields[],
): Record<string, unknown> | null {
  if (!hasNamedOptions(options)) return null;
  return {
    ...(optionsLabel && { label: optionsLabel }),
    options: options.map((option) => ({
      key: option.key,
      label: option.label,
      position: option.position,
      active: option.isActive,
      ...(option.warrantyMonths != null && {
        warrantyMonths: option.warrantyMonths,
      }),
      ...(option.durationMinutes != null && {
        durationMinutes: option.durationMinutes,
      }),
      ...(option.durationMaxMinutes != null && {
        durationMaxMinutes: option.durationMaxMinutes,
      }),
      ...(option.description && { description: option.description }),
    })),
  };
}

/**
 * A template's columns as sync data sends them: `hasVariants` and `variantSchema`
 * built from its options. Also the before/after of a lookup change, so an option edit
 * re-syncs what it did as a variantSchema edit.
 */
export function templateOptionColumns(template: {
  optionsLabel: string | null;
  options: ServiceOptionFields[];
}): { hasVariants: boolean; variantSchema: Record<string, unknown> | null } {
  return {
    hasVariants: hasNamedOptions(template.options),
    variantSchema: optionsAsVariantSchema(
      template.optionsLabel,
      template.options,
    ),
  };
}

/**
 * The type's icon as the old `ui` object, so the source field `serviceTemplate.ui.icon`
 * sends the same address while a store still maps it; also the `ui` lookup column, so
 * an icon change re-syncs those repairs. Removed once stores map
 * `serviceTemplate.iconUrl` (docs/design/service-model.md → Service type display
 * fields, step 5).
 */
export function templateUiColumn(template: {
  iconUrl: string | null;
}): Record<string, string> {
  return template.iconUrl ? { icon: template.iconUrl } : {};
}

export interface OrderedService {
  serviceTemplate?: { position?: number } | null;
  serviceOption?: { position?: number } | null;
}

/**
 * Sort comparator for services as they are sent to providers: serviceTemplate
 * position descending, then option position descending.
 */
export function compareServicesForSync(
  a: OrderedService | null | undefined,
  b: OrderedService | null | undefined,
): number {
  const templateDiff =
    (b?.serviceTemplate?.position ?? 0) - (a?.serviceTemplate?.position ?? 0);
  if (templateDiff !== 0) return templateDiff;
  return (b?.serviceOption?.position ?? 0) - (a?.serviceOption?.position ?? 0);
}

// Select for the services listed in another service's sync data (relatedServices)
/**
 * The repairs a store lists (a device page's repairs, a repair's related repairs): active,
 * of an active type. A deactivated repair or type drops out of the lists that show it.
 */
export const offeredServiceWhere = {
  isActive: true,
  serviceTemplate: { isActive: true },
} satisfies Prisma.ServiceWhereInput;

// offeredServiceWhere for a loaded repair
export const isOffered = (service: {
  isActive: boolean;
  serviceTemplate: { isActive: boolean };
}): boolean => service.isActive && service.serviceTemplate.isActive;

// The sync data fields that decide whether a record's own store page is shown: a
// repair's isOffered, a node's isActive (entities have neither and are always shown)
export const PAGE_SHOWN_FIELDS = ['isOffered', 'isActive'] as const;

/**
 * Whether a record's own store page is shown. A metaobject type with statuses
 * (Shopify's publishable) gets a DRAFT entry otherwise, which has no page (G11).
 */
export const isPageShown = (data: Record<string, unknown>): boolean =>
  (data['isOffered'] ?? data['isActive']) !== false;

export const relatedServiceSelect = {
  id: true,
  name: true,
  slug: true,
  sku: true,
  price: true,
  campaignPrice: true,
  campaignStartsAt: true,
  campaignEndsAt: true,
  isActive: true,
  serviceOption: { select: { key: true, position: true } },
  serviceTemplate: {
    select: { id: true, key: true, name: true, position: true },
  },
} satisfies Prisma.ServiceSelect;

export type RelatedServiceRow = Prisma.ServiceGetPayload<{
  select: typeof relatedServiceSelect;
}>;

/**
 * The related services of a service's sync data, sorted like every service list:
 * the current price, and the option's key as variantKey.
 */
export function toRelatedServices(rows: RelatedServiceRow[], at?: Date) {
  return [...rows]
    .sort(compareServicesForSync)
    .map(({ serviceOption, ...row }) => ({
      ...withCurrentPrice(row, at),
      variantKey: serviceOption.key,
    }));
}
