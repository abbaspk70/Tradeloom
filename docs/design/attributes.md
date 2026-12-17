# Entity attributes: guidelines

Status: proposed 2026-12-17; key format and one-value attributes enforced in code 2026-12-17. Covers how the shop defines device attributes, their values and how they reach the store. The review of today's attributes is at the end.

## What an attribute is, and what reaches the store

An attribute is a fact about a device that has a fixed list of possible values: colour, storage, device category, biometrics, model number. A device is linked to one or more of those values.

Only two things leave Tradeloom: the attribute's **key** and the **labels** of the device's values. The store gets `{ "<key>": ["<label>", …] }` (mapping "Attributes (all)") or one attribute's labels (`attributes.<key>`); texts get the labels through `{attribute.<key>}`. The attribute's name, the values' stored values and the settings below stay in Tradeloom.

| Setting | What it does today |
|---|---|
| Key | Names the attribute in the store data, in mappings and in `{attribute.<key>}` |
| Name | Shown on Tradeloom's screens and in the mapping picker |
| Value | The value's stable identifier in Tradeloom (imports, drafts) |
| Label | **What customers read**: sent to the store and filled into texts |
| One value per entity | Every write refuses a second value (screens, entity CSV import, the Claude app's drafts); switching it on is refused while an entity has several |
| Trade-in prices / Asked first | Used by trade-in (storage; colour) |
| Data type, unit, filterable | **Nothing yet**: stored only. Put a unit in the label ("128 GB"); the store decides what it filters on |

## When to add an attribute

- **A fact about a device**, with a short list of possible values, that customers see or filter on, or that texts mention: an attribute.
- **Where the device sits or which template it uses** (brand, series, device): the entity type, not an attribute.
- **A fact about a repair** (symptoms, what is included): a custom field on the service type or the repair, not an attribute.
- **A value Tradeloom calculates, checks or prices with** (a price, a warranty, a repair time): a column, built in code (repair-page-data.md, principle 4). Storage is the exception: trade-in prices hang on its values.
- **Free text that differs on every device** (a description): not an attribute. An attribute whose values are each used by one device only is a sign of this.

## Keys

- Lower-case English, words joined by `_`: `device_category`, `model_number`, `parts_pairing`. Letters, digits and `_` only, starting with a letter, or `{attribute.<key>}` cannot name it; the form and the CSV import refuse other keys, and the form warns before a key is changed.
- **Never change a key once the store uses it.** The theme reads it (`attributes.device_category`), mappings and texts name it; a changed key empties all of them until each is updated.

## Names

- Swedish, as the shop calls it: Färg, Lagring, Enhetstyp, Modellnummer. Tradeloom only shows the name on its own screens, so this is for the people working in it.

## Values and labels

- **Value**: lower-case, `-` between words, never changed once used (`space-gray`, `128gb`). It can be left empty in a CSV: it is made from the label.
- **Label**: what customers read, in **Swedish**, unless it is a product name: "Svart", "Surfplatta", "Ansiktsigenkänning", but "Face ID", "Touch ID". A colour is named as the manufacturer names it on its Swedish site.
- Capital first letter, as in a filter list ("Surfplatta"). Write texts so the label fits after a word ("Enhetstyp: {attribute.device_category}"); a label is not written to read in the middle of a sentence.
- One way of writing per attribute: "128 GB", "1 TB" (number, space, unit); model numbers as the manufacturer prints them ("A2846").
- **One value per fact.** Don't mix a general value and a brand-specific one for the same thing: a device gets "Face ID" or "Ansiktsigenkänning", never both, and the attribute's list says which devices get which (Apple's names for Apple devices, the general term for others).
- A label change is sent to the store for every device that has the value (a re-sync of those devices and their pages and repairs where mapped).

## One value or several

Decide it per attribute when creating it: tick **One value per entity** (CSV column `singleValue`) for the first kind, and Tradeloom refuses a second value everywhere. The device screen offers no second value; remove the current one first.

- **One value per device**: device category, biometrics, parts pairing. In texts `{attribute.<key>}` then reads as one word.
- **Several values per device**: colours, storage sizes and model numbers a model comes in. In texts they read comma-joined ("Svart, Vit"), so use them in lists, not in sentences.

## Yes/no facts

Give the attribute two values, `ja` = "Ja" and `nej` = "Nej", and link every device to one of them. A device without a value means "not known yet", not "no". (Data type "Boolean" alone gives a device nothing to be linked to.)

## Filling values

- **Many devices at once:** the Entities CSV export and import, or the Claude app (draft attribute values; an admin approves in Drafts → Entities).
- **Values come from the manufacturer's data or the shop, never guessed.** The Claude app says where each value comes from; values it is unsure of are left for the shop.
- **New attributes and long value lists:** Entity Attributes → Import CSV (adds only; it never changes or removes).

## Reaching the store

- The entities mapping set sends "Attributes (all)" to the `attributes` JSON field: every attribute of the device, by key. A new attribute reaches the store with the next sync of each device, with no mapping change.
- An attribute the theme shows or filters on by itself can also get its own field (`attributes.<key>`, `json` transformer to a list field).
- Internal attributes (used only in Tradeloom or by trade-in) are sent too, since "all" means all; the theme shows only the keys it knows.

## Today's attributes (2026-12-17, live)

| Key | Name | One or several | Devices | Notes |
|---|---|---|---|---|
| `device_category` | Enhetstyp | one (tick One value) | 536 of 536 | Labels in English (Smartphone, Tablet, Laptop, Smartwatch): Swedish would be Mobil, Surfplatta, Bärbar dator, Smartklocka |
| `biometrics` | Biometrics | one (tick One value) | 512 | Labels in English; "Face recognition" and "Fingerprint recognition" → Ansiktsigenkänning, Fingeravtryck; Face ID and Touch ID stay. Name → Biometri |
| `parts_pairing` | Parts Pairing | one (tick One value) | 0 | Data type Boolean and no values: give it Ja and Nej (see Yes/no). Name → Delparning, or what the shop calls it |
| `model_number` | Modellnummer | several | 34 | Fine; on 34 devices so far |
| `storage` | Lagring | several | 44 | Trade-in prices; fine |
| `color` | Färg | several | 44 | Labels in English (Black, White, Space Gray): the manufacturer's Swedish colour names |

Changing the English labels re-syncs every device that has them (all 536 for device category); do it in one go, from Entity Attributes → each value's label.
