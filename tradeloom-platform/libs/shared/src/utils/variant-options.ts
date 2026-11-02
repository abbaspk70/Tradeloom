// A service template's variantSchema.options comes in two formats:
// an array `[{ key: "k1", label: "L1", position: 1 }]` or an object
// `{ k1: { label: "L1", position: 1 } }` (older data also uses `Label`).
interface VariantOption {
  key?: string;
  label?: string;
  Label?: string;
  position?: number;
  warrantyMonths?: number | null;
  durationMinutes?: number | null;
  description?: string | null;
}

export function findVariantOption(
  variantKey: string,
  variantSchema: unknown,
): VariantOption | undefined {
  const options = (variantSchema as { options?: unknown } | null | undefined)
    ?.options;
  if (!options || typeof options !== 'object') return undefined;
  if (Array.isArray(options)) {
    return (options as VariantOption[]).find((opt) => opt.key === variantKey);
  }
  return (options as Record<string, VariantOption | undefined>)[variantKey];
}

/** The label of a service's variant option; the key when it has none, '' without a key. */
export function variantOptionLabel(
  variantKey: string | null | undefined,
  variantSchema: unknown,
): string {
  if (!variantKey) return '';
  const option = findVariantOption(variantKey, variantSchema);
  return option?.label || option?.Label || variantKey;
}

/** The position of a service's variant option (0 when unknown). */
export function variantOptionPosition(
  variantKey: string | null | undefined,
  variantSchema: unknown,
): number {
  if (!variantKey) return 0;
  return findVariantOption(variantKey, variantSchema)?.position ?? 0;
}

export interface OrderedService {
  variantKey?: string | null;
  serviceTemplate?: { position?: number; variantSchema?: unknown } | null;
}

/**
 * Sort comparator for services as they are sent to providers: serviceTemplate
 * position descending, then variant option position descending.
 */
export function compareServicesForSync(
  a: OrderedService | null | undefined,
  b: OrderedService | null | undefined,
): number {
  const templateDiff =
    (b?.serviceTemplate?.position ?? 0) - (a?.serviceTemplate?.position ?? 0);
  if (templateDiff !== 0) return templateDiff;
  return (
    variantOptionPosition(b?.variantKey, b?.serviceTemplate?.variantSchema) -
    variantOptionPosition(a?.variantKey, a?.serviceTemplate?.variantSchema)
  );
}
