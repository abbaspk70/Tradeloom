// Mapping assist: the source field a store field most likely takes, by name.
// The mapping form suggests it for store fields no row maps yet; the shop confirms with Add.

// A store field's own name: "fields.price_from" → "price_from", "metafields.custom.warranty" → "warranty"
const storeFieldName = (targetKey: string): string =>
  targetKey.replace(/^fields\./, '').replace(/^metafields\.[^.]+\./, '');

// Case, underscores, dashes and dots ignored: price_from = priceFrom, entity_name = entity.name
const normalize = (name: string): string =>
  name.toLowerCase().replace(/[._\-\s]/g, '');

// Shop-defined data: its own key is the name the shop gave it, whatever the path
const SHOP_DEFINED = /^(?:entity\.)?(?:customFields|attributes)\.([^.]+)$/;

// A reference sends an id: children ↔ children[].id, entity ↔ entity.id
const REFERENCE_ID = /^(.+?)(?:\[\])?\.id$/;

/**
 * The source field whose name matches a store field, or undefined; never a guess between
 * several. Text and value fields match a whole key (`seo_title` ↔ `seoTitle`) or the key
 * of a custom field or attribute (`warranty` ↔ `customFields.warranty`); list fields
 * (`children[].name`) need a template and never match. Reference fields match the id of
 * the record or list of that name (`children` ↔ `children[].id`).
 */
export function matchSourceField(
  targetKey: string,
  sourceKeys: readonly string[],
  { reference = false }: { reference?: boolean } = {},
): string | undefined {
  const wanted = normalize(storeFieldName(targetKey));
  if (!wanted) return undefined;
  const only = (keys: string[]) => (keys.length === 1 ? keys[0] : undefined);
  if (reference) {
    return only(
      sourceKeys.filter((key) => {
        const record = REFERENCE_ID.exec(key)?.[1];
        return record !== undefined && normalize(record) === wanted;
      }),
    );
  }
  const candidates = sourceKeys.filter((key) => !key.includes('[]'));
  const whole = candidates.find((key) => normalize(key) === wanted);
  if (whole) return whole;
  return only(
    candidates.filter((key) => {
      const own = SHOP_DEFINED.exec(key)?.[1];
      return own !== undefined && normalize(own) === wanted;
    }),
  );
}
