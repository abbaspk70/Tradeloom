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
} as const;

export type ContractMessageKey = keyof typeof CONTRACT_MESSAGES;
export type ContractMessageValues = Record<string, string>;

/** A message with its {name} values filled in */
export function contractMessage(
  key: ContractMessageKey,
  values: ContractMessageValues = {},
): string {
  return CONTRACT_MESSAGES[key].replace(
    /\{(\w+)\}/g,
    (whole, name: string) => values[name] ?? whole,
  );
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const PATTERNS = (Object.keys(CONTRACT_MESSAGES) as ContractMessageKey[])
  .map(
    (key) => {
      const names: string[] = [];
      const source = CONTRACT_MESSAGES[key]
        .split(/(\{\w+\})/)
        .map((part) => {
          const name = /^\{(\w+)\}$/.exec(part)?.[1];
          if (!name) return escape(part);
          names.push(name);
          return '(.+)';
        })
        .join('');
      return { key, names, pattern: new RegExp(`^${source}$`) };
    },
    // Exact messages first: "Only nodes can sync to collections" is not "Only {names}"
  )
  .sort((a, b) => a.names.length - b.names.length);

/** Which message a text is, with its values (a validation answer from the API, a Zod issue) */
export function readContractMessage(
  text: string,
): { key: ContractMessageKey; values: ContractMessageValues } | null {
  for (const { key, names, pattern } of PATTERNS) {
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
}
