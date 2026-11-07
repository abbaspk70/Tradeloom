# Mapping assist: field types, suggestions and preview

Status: approved 2026-11-07 (three steps, in order). Nothing changes on the store: mappings only take effect on the next sync, and the preview never writes.

## Why

Adding a field to the store takes more knowledge than it should. Each new Shopify field means a mapping row where the shop picks the source field, the Shopify field, the transformer and, for references, a hidden `resourceType` / `targetType` pair. A wrong pair leaves the reference pending for ever (the `collection_gid` case, 2026-11-05). Checking the result takes a sync or a hand-written dry run.

What the form does today (2026-11-07):

- **+ Add Field** creates a row with the first source field, the first target field and `string`.
- The backend reads each Shopify field's exact type (`collection_reference`, `number_decimal`, `list.metaobject_reference`, …) and reduces it to a coarse one (`mapShopifyFieldType`): every reference and list becomes `string`, multi-line text `string` (it needs `multi_line_text`), rich text `html` (it needs `richtext`). The form does not use even that.
- Every transformer is offered for every field.
- Reference settings are two raw dropdowns.
- Nothing shows which Shopify fields are unmapped or warns about a required one.
- There is no preview.

## Steps

### 1. Transformer and reference settings from the field type

Target fields keep the provider's exact type (`providerType`) and carry the transformers that fit it (`transformers`, most fitting first) and, when one is certain, a `suggestion` (transformer and config). Choosing a target field in a row applies its suggestion; the transformer list shows the fitting ones (a row whose saved transformer is not among them keeps it, marked). Existing rows are never changed by loading the form.

| Shopify type | Transformers (first = suggested) | Suggested config |
|---|---|---|
| single line text, url, color, date, date_time | string, template, price | — |
| multi-line text | multi_line_text, string, template | — |
| rich text | richtext | — |
| number_integer, number_decimal | number, price | — |
| boolean | boolean | — |
| json | json | — |
| file_reference (and list) | shopify_image_gid | — |
| collection_reference (and list) | shopify_reference_gid | `node` → `collection` (only nodes target collections) |
| metaobject_reference (and list) | shopify_reference_gid | the field's definition (validation `metaobject_definition_id`) → the active mapping sets syncing to that definition; one resource type among them → that type → `metaobject`; none or several → no suggestion |
| product_reference (and list) | shopify_reference_gid | the active `product` mapping sets; one resource type → it → `product` |
| any other | all (no narrowing) | — |

Static target fields (a collection's `title`, a metaobject's `handle`) have no provider type and are not narrowed.

### 2. Not-mapped fields with suggestions

Below the rows, the target fields with no row (required ones first), each with a suggested source field and **Add**. `matchSourceField` (`@tradeloom/contracts`) never guesses between several fields; it ignores case, `_`, `-`, `.` and the `fields.` / `metafields.<ns>.` prefix:

- a text or value field matches a whole source key (`price_from` ↔ `priceFrom`, `entity_name` ↔ `entity.name`) or the key of a custom field or attribute (`warranty` ↔ `customFields.warranty`); a related record's field by its last segment does not (`description` ↔ `nodeType.description` was wrong); list fields (`children[].name`) never match;
- a reference field matches the id of the record or list of that name (`children` ↔ `children[].id`, `entity` ↔ `entity.id`).

Otherwise **Add** creates the row with the target's suggestion and no source; Save waits until one is picked.

### 3. Preview on a real record

The form previews its rows as they are (saved or not) on one record of the set's resource type, picked by name (`search`, Previous/Next with `skip`; names in order). Each enabled row with a source shows the value a sync would send: the data from `SourceDataService`, prepared for the set by `prepareSyncData` (the sync's own step, moved out of `MappingSyncService`), transformed by the provider adapter. Nothing is written. References show the GIDs found, or why a value is empty or pending. The image transformer uploads while it transforms; without credentials it does not, so the preview shows the URL of an image not in the store yet, with a note. Run on request; when rows change after a preview the panel says so. `POST /integrations/mapping-sets/preview` (`MappingPreviewSchema` → `MappingPreviewResultSchema`), tenant-scoped (connection and record).

## Risks

- **A suggestion that is wrong for a shop**: it only fills the row; the shop sees and can change it before saving.
- **Narrowed lists hide a transformer a shop used deliberately**: saved rows keep theirs, marked as not fitting; nothing changes on load.
- **Preview diverging from the sync**: it uses the same builder and adapter call; only the image upload is skipped.

## Progress

| Step | State |
|---|---|
| 1 | **Done 2026-11-07:** `providerType`, `transformers` and `suggestion` on target fields (`TargetFieldsService`, `shopifyFieldAssist`); the row applies the suggestion when a field is chosen and lists the fitting transformers. Checked read-only against phoneneed.se's `category` and `repairs` definitions: every saved mapping matches its suggestion except `repairs.price_integer` (saved `string` on an Integer field, suggested `number`; Shopify accepts both, left as is). Browser check on the throwaway stack with the real `category` fields (`fe-mapping-assist.js`): saved misfit kept and marked, collection list → reference with node → collection, JSON → json, multi-line → multi_line_text |
| 2 | **Done 2026-11-07:** `matchSourceField` and the not-mapped list (`UnmappedTargetFields`). Checked read-only against phoneneed.se's hand-made mappings: `category` 14 of 25 rows match the saved source, 1 differs (`image` ↔ `image`, saved `entity.image`), 10 no suggestion; `repairs` 9 of 17 match, 8 no suggestion; no wrong guess. Browser check on the throwaway stack (`fe-unmapped.js`) |
| 3 | **Done 2026-11-07:** `MappingPreviewService`, `POST /integrations/mapping-sets/preview`, `MappingPreview` panel; `prepareSyncData` shared with the sync. Checked read-only on phoneneed.se's saved rows (dev DB, Shopify stubbed to throw): Laga iPhone 15 gives price from 599, 11 repairs, JSON-LD, product and repair GIDs, `collection_gid` empty (service pages get no collection); iPhone 15 Batteribyte gives 999, FAQ, labels, JSON-LD. Browser check on the throwaway stack (`fe-preview.js`): values, disabled row left out, Next, stale mark, search; tenant check: another tenant's connection is a 404 |
