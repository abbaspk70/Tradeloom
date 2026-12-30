// The contracts' own validation messages (docs/design/languages.md): English here, as the
// API answers them and the connector reads them; the dashboard shows each key's text in
// the reader's language (`contractMessages.<key>` in its message files, a frontend test
// fails while a language lacks one). A schema's own message is always one of these.

export const CONTRACT_MESSAGES = {
  scopesRepeat: 'Scopes must not repeat',
  pricesNeedServices: 'prices:draft needs services:draft',
  httpAddress: 'Must start with http:// or https://',
  currencyCode: 'A three-letter currency code, e.g. SEK',
  websiteOrigin: 'A website address like https://www.example.com (no path)',
  httpsAddress: 'An address starting with https://',
  onlyPlaceholders: 'Only {names}',
  teaserDelay: '0 (never) or 3 to 60 seconds',
  colour: 'A colour like #2563eb',
  eachQuestionOnce: 'Each question once',
  eachPathOnce: 'Each path once',
  eachWebsiteOnce: 'Each website once',
  productStoreAllowed: 'The store must be one of your Allowed websites',
  aboveThePrice: 'must be above the price',
  notWithFromPrice: 'cannot go with a from price',
  chatKey: 'Not a chat key',
  emailOrPhone: 'An email address or a phone number',
  draftKey: 'Letters, digits, - and _ only, up to 50',
  changeSetNeedsTitle: 'A new change set needs a title and a summary',
  atLeastOneChange: 'Name at least one change',
  tagOrProductType: 'Give a tag, a product type or both',
  onlyNodesToCollections: 'Only nodes can sync to collections',
  planKey: 'Lower-case letters, digits and _ (2–40)',
  eachFeatureOnce: 'Each feature once',
  onePricePerCurrency: 'One price per currency and interval',
  eachPlanOnce: 'Each plan once',
  optionKey: 'Lowercase letters, digits, - and _',
  atLeastOneOption: 'A service type needs at least one option',
  campaignEnds: 'The campaign must end after it starts',
  nothingToChange: 'Nothing to change',
  periodCloses: 'A period closes after it opens',
  countryCode: 'A two-letter country code, e.g. SE',
  tradeInPageField:
    'Give at least one of description, seoTitle, seoDescription',
  swishNumber: 'A Swish number has 8 to 15 digits',
  accountNumber: 'An account number has 5 to 15 digits',
  phoneNumber: 'Enter a phone number',
  postalCode: 'Enter a postal code',
  attributeKey:
    'Use lower-case letters, digits and underscores, starting with a letter (e.g. device_category)',
  timeOfDay: 'Use HH:MM, e.g. 10:00',
  fieldPath: 'Must be a dot-separated field path',
  optionsNeedNames: 'With more than one option, every option needs a name',
  optionNamesRepeat: 'Two options have the same name',
  namePatternNeeds: 'The name pattern needs {placeholder}',
  namePatternPlaceholders: 'A name pattern can use {names}',
  serviceTypeOrEntity: 'Name a service type or an entity',
  customFieldKey: 'Use lowercase letters, digits and _, starting with a letter',
  pageRef: 'A page id or "draft:<key>"',
  clearingNumber: 'A clearing number has 4 or 5 digits',
  redirectUri:
    'Redirect URIs must be https (or http on localhost), without a fragment',
  pathPattern:
    'A path starting with /, e.g. /checkout, or /cart* for every path starting so',
  aPhoneNumber: 'A phone number',
  tradeInTemplateField:
    'Give at least one of descriptionTemplate, seoTitleTemplate, seoDescriptionTemplate, faq',
} as const;

export type ContractMessageKey = keyof typeof CONTRACT_MESSAGES;
export type ContractMessageValues = Record<string, string>;

/** A template with its {name} values filled in */
export function fillTemplate(
  template: string,
  values: ContractMessageValues = {},
): string {
  return template.replace(
    /\{(\w+)\}/g,
    (whole, name: string) => values[name] ?? whole,
  );
}

/** A message with its {name} values filled in */
export function contractMessage(
  key: ContractMessageKey,
  values: ContractMessageValues = {},
): string {
  return fillTemplate(CONTRACT_MESSAGES[key], values);
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Reads a text back to its template's key and values: exact templates first, then the
 * most specific ("Only nodes can sync to collections" is not "Only {names}")
 */
export function templateReader<K extends string>(
  templates: Record<K, string>,
): (text: string) => { key: K; values: ContractMessageValues } | null {
  const patterns = (Object.keys(templates) as K[])
    .map((key) => {
      const names: string[] = [];
      const parts = templates[key].split(/(\{\w+\})/);
      const source = parts
        .map((part) => {
          const name = /^\{(\w+)\}$/.exec(part)?.[1];
          if (!name) return escape(part);
          names.push(name);
          return '([\\s\\S]+?)';
        })
        .join('');
      const literal = parts.filter((part) => !/^\{\w+\}$/.test(part)).join('');
      return {
        key,
        names,
        literal: literal.length,
        pattern: new RegExp(`^${source}$`),
      };
    })
    .sort((a, b) => a.names.length - b.names.length || b.literal - a.literal);
  return (text) => {
    for (const { key, names, pattern } of patterns) {
      const match = pattern.exec(text);
      if (match)
        return {
          key,
          values: Object.fromEntries(
            names.map((name, index) => [name, match[index + 1]]),
          ),
        };
    }
    return null;
  };
}

/** Which message a text is, with its values (a validation answer from the API, a Zod issue) */
export const readContractMessage = templateReader(CONTRACT_MESSAGES);

// The row errors of the CSV imports (entities, attributes, pages, services, trade-in
// prices), English for the API and the connector; the dashboard shows
// `importMessages.<key>` in the reader's language. {what} is a record kind of
// IMPORT_RECORD_KINDS, {error} another message (read again).
export const IMPORT_MESSAGES = {
  recordNotFound: '{what} "{cell}" not found',
  recordAmbiguousId: '{what} "{cell}" matches {count}: {handles}; use the id',
  recordAmbiguous:
    '{what} "{cell}" matches {count}: {handles}; use the {handleName} or id',
  nameRequired: 'Name is required',
  attributeNotFound: "Attribute '{key}' not found",
  valueNotCreated:
    "Failed to create value '{value}' for attribute '{key}': {error}",
  attributesNotAssigned: 'Failed to assign attributes: {error}',
  variantsNotAssigned: 'Failed to assign variants: {error}',
  attributeKeyInvalid:
    'Key "{key}" may hold only lower-case letters, digits and underscores, and starts with a letter',
  attributeDiffers:
    '{column} "{given}" differs from row {row} ("{earlier}") for the new attribute "{key}"',
  attributeNeedsName: 'The new attribute "{key}" needs a name',
  valueOnOtherRow: 'Value "{value}" is also on row {row}, labelled "{label}"',
  labelOnOtherRow: 'Label "{label}" is also on row {row}, with value "{value}"',
  serviceRow: 'Service "{name}": {error}',
  variantNotOfEntity:
    'Entity variant "{variant}" is not one of {entity}\'s variants',
  noServiceWithId: 'No service with id {id}',
  slugOfOtherEntity:
    'Slug "{slug}" is used by "{name}" of another entity; give this row its own slug, or add the ID column to move that service',
  slugUsedBy: 'Slug "{slug}" is used by "{name}"',
} as const;

export type ImportMessageKey = keyof typeof IMPORT_MESSAGES;

/** The record kinds a row error names ({what}); the dashboard's word for each in `importMessages.kinds` */
export const IMPORT_RECORD_KINDS = {
  entity: 'Entity',
  entityType: 'Entity type',
  entityVariant: 'Entity variant',
  variant: 'Variant',
  parent: 'Parent',
  parentNode: 'Parent node',
  nodeGroup: 'Node group',
  nodeType: 'Node type',
  serviceType: 'Template',
} as const;

export type ImportRecordKind =
  (typeof IMPORT_RECORD_KINDS)[keyof typeof IMPORT_RECORD_KINDS];

/** A row error with its {name} values filled in */
export function importMessage(
  key: ImportMessageKey,
  values: ContractMessageValues = {},
): string {
  return fillTemplate(IMPORT_MESSAGES[key], values);
}

/** Which row error a text is, with its values */
export const readImportMessage = templateReader(IMPORT_MESSAGES);

// What the drafts' checks warn of, and why an approval skipped or stopped at a draft
// (stored with the draft; the connector reads the same English). The dashboard shows
// `draftMessages.<key>` in the reader's language; a stored text reads back as long as
// its template stays. A new warning or reason is a template here, never a literal.
export const DRAFT_MESSAGES = {
  seoTitleLong: 'SEO title is {length} characters (guideline: {max})',
  seoDescriptionLong:
    'SEO description is {length} characters (guideline: {max})',
  pricesRemovedFor: 'Removes the price for {sizes}',
  sizePriceChange: '{size}: {before} → {after} ({percent}%)',
  fieldUnchanged: '{field} unchanged',
  unknownPlaceholder: '{field}: unknown placeholder {names} (shown as written)',
  ownTextRemoved:
    "{field}: the device's own text removed, the template applies",
  noTradeInPrice:
    'The device has no trade-in price: its page reaches the store only once it has one',
  everyTradeInPageOne:
    'Changes the trade-in page of every device without its own text (1 priced device)',
  everyTradeInPage:
    'Changes the trade-in page of every device without its own text ({count} priced devices)',
  faqQuestionRemoved: 'faq: 1 question removed ({questions})',
  faqQuestionsRemoved: 'faq: {count} questions removed ({questions})',
  noImage: 'No image: the store shows none until one is set',
  onlyOneOfType: '{parent} has no other {type}',
  onlyOneEntity: '{parent} has no other entity of this type',
  sameImage: 'The image is the one the entity has now',
  sameAltText: 'The alt text is the one the entity has now',
  newValues: 'Creates new values: {values}',
  sameAttributeValues: '{attribute}: the values the entity has now',
  attributeRemoved: 'Removes {attribute} (now {values})',
  attributeReplaced: 'Replaces {attribute} (now {values})',
  noPrice: 'No price: not offered in the store until one is set',
  createdOff: 'Created switched off: not in the store',
  priceRemoved: 'Removes the price (now {before})',
  priceChange: 'Price {before} → {after} ({percent} %)',
  switchesOff: 'Switches the service off: it leaves the store',
  skuChanged: 'Changes the SKU (now {sku})',
  skuRemoved: 'Removes the SKU (now {sku})',
  noSuchAttribute:
    '{placeholder}: the shop has no attribute "{key}", so the text gets it empty',
  gapOneOfType:
    '1 repair of this type has a device without {attribute}: their text gets it empty',
  gapManyOfType:
    '{count} repairs of this type have devices without {attribute}: their text gets it empty',
  gapOneOfOption:
    '1 repair of this part type has a device without {attribute}: their text gets it empty',
  gapManyOfOption:
    '{count} repairs of this part type have devices without {attribute}: their text gets it empty',
  entityEdited: 'The entity was edited after this draft was made',
  pageEdited: 'The page was edited after this draft was made',
  recordEdited: 'The record was edited after this draft was made',
  combinationTaken:
    '"{holder}" was created for this combination after this draft was made',
  tradeInPricesChanged: 'The device’s trade-in prices changed after drafting',
  tradeInTextsChanged:
    'The device’s trade-in page texts changed after drafting',
  tradeInTemplatesChanged: 'The trade-in page templates changed after drafting',
  recordDeleted: 'The record was deleted after this draft was made',
  sameQuestionExists: 'The bot already has this question: "{question}"',
  sameServiceExists: 'A service named "{name}" exists',
  chatQuestionsFull:
    'The bot has {count} of {max} questions: approving needs room for {adding} more',
  webPageListed: 'The page was added to the list after this draft was made',
  webPageNotAllowed:
    'Not one of the shop’s website addresses (Chat → Settings → Allowed websites)',
  chatWebPagesFull:
    'The bot has {count} of {max} web pages: approving needs room for {adding} more',
  unexpected: 'Unexpected error; see the service log',
} as const;

export type DraftMessageKey = keyof typeof DRAFT_MESSAGES;

/** A draft's warning or reason with its {name} values filled in */
export function draftMessage(
  key: DraftMessageKey,
  values: ContractMessageValues = {},
): string {
  return fillTemplate(DRAFT_MESSAGES[key], values);
}

/** Which warning or reason a stored text is, with its values */
export const readDraftMessage = templateReader(DRAFT_MESSAGES);
