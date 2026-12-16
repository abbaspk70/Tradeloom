// Placeholders a repair type's texts can use (description, part type descriptions,
// SEO templates, custom text fields), filled per repair. Tradeloom sends the filled
// text, so a store never repeats this; the screens use it for previews.

export const REPAIR_PLACEHOLDERS = {
  entity_name: 'Device name, e.g. iPhone 15',
  variant_name: 'Part type, e.g. Original',
  entity_variant_name: 'Device variant, e.g. Pro',
  service_name: 'The repair’s name',
  template_name: 'Repair type, e.g. Skärmbyte',
  price: 'Price, e.g. 1 299 ("från 1 299" for a starting price)',
  price_from:
    'Price of this repair type for the device: "från 799 kr" when its part types differ in price or it is a starting price, else "799 kr"',
  booking_url: 'Booking link of the business profile, opening on this repair',
  warranty: 'Warranty, e.g. 12 månaders garanti',
  duration: 'Repair time, e.g. 45 min',
} as const;
export type RepairPlaceholder = keyof typeof REPAIR_PLACEHOLDERS;

/**
 * {attribute.<key>}: the device's values of one of the shop's attributes (e.g.
 * {attribute.screen_type} → "OLED"), comma-joined; empty when the device has none.
 */
export const ATTRIBUTE_PLACEHOLDER_PREFIX = 'attribute.';
export type AttributePlaceholder = `attribute.${string}`;
export const attributePlaceholder = (key: string): AttributePlaceholder =>
  `${ATTRIBUTE_PLACEHOLDER_PREFIX}${key}`;

export type PlaceholderValues = Partial<
  Record<RepairPlaceholder | AttributePlaceholder, string>
>;

/** The device's attribute values as placeholder values ({ 'attribute.color': 'Black, White' }) */
export function attributePlaceholderValues(
  attributes: Readonly<Record<string, readonly string[]>> | null | undefined,
): Partial<Record<AttributePlaceholder, string>> {
  return Object.fromEntries(
    Object.entries(attributes ?? {}).map(([key, labels]) => [
      attributePlaceholder(key),
      labels.join(', '),
    ]),
  );
}

/**
 * An attribute placeholder the device has no value for is filled empty, never left as
 * written in a store text (a fillPlaceholders fallback)
 */
export const emptyAttributePlaceholder = (name: string): string | undefined =>
  name.startsWith(ATTRIBUTE_PLACEHOLDER_PREFIX) ? '' : undefined;

/**
 * The placeholders in a repair type's text that are neither repair placeholders nor
 * one of the shop's attributes (shown as a warning where the text is edited)
 */
export function unknownRepairPlaceholders(
  text: string,
  attributeKeys: readonly string[],
): string[] {
  const attributes = new Set<string>(attributeKeys.map(attributePlaceholder));
  return placeholdersIn(text).filter(
    (name) =>
      !Object.hasOwn(REPAIR_PLACEHOLDERS, name) && !attributes.has(name),
  );
}

// {entity_name}; dots allow the Shopify adapter's older path placeholders
const PLACEHOLDER = /\{([a-zA-Z_][a-zA-Z0-9_.]*)\}/g;

// Text as HTML text or a double-quoted attribute value
export const escapeHtml = (text: string): string =>
  text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/**
 * The text with its placeholders filled. `html` escapes the values (a device named
 * "A & B" stays valid HTML). A placeholder without a value is left as written, so a
 * typo shows instead of disappearing; `fallback` can resolve others.
 */
export function fillPlaceholders(
  text: string,
  // Repair placeholders, or another set's (trade-in pages)
  values: PlaceholderValues | Readonly<Record<string, string | undefined>>,
  options: {
    html?: boolean;
    fallback?: (name: string) => string | undefined;
  } = {},
): string {
  return text.replace(PLACEHOLDER, (written, name: string) => {
    const value =
      (values as Record<string, string | undefined>)[name] ??
      options.fallback?.(name);
    if (value === undefined) return written;
    return options.html ? escapeHtml(value) : value;
  });
}

/** The placeholder names used in a text (for the editors' hints). */
export function placeholdersIn(text: string): string[] {
  return [...new Set([...text.matchAll(PLACEHOLDER)].map((match) => match[1]))];
}

// A service's name from its type's pattern: the placeholders a name may use, and the
// pattern every type starts with (the order generation has always used)
export const SERVICE_NAME_PLACEHOLDERS = [
  'entity_name',
  'entity_variant_name',
  'template_name',
  'variant_name',
] as const satisfies readonly RepairPlaceholder[];
export const DEFAULT_SERVICE_NAME_PATTERN =
  '{entity_name} {entity_variant_name} {template_name} {variant_name}';

/**
 * A service's name from a pattern (the default when none): an empty value (no device
 * variant, an unnamed option) leaves no double space.
 */
export function serviceName(
  pattern: string | null | undefined,
  values: Partial<Record<(typeof SERVICE_NAME_PLACEHOLDERS)[number], string>>,
): string {
  // Every name placeholder has a value, '' when missing, so none is left as written
  const filled = fillPlaceholders(
    pattern || DEFAULT_SERVICE_NAME_PATTERN,
    Object.fromEntries(
      SERVICE_NAME_PLACEHOLDERS.map((name) => [name, values[name] ?? '']),
    ),
  );
  return filled.replace(/\s+/g, ' ').trim();
}
