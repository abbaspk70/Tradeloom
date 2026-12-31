import type { TenantFeature } from '@tradeloom/contracts';

// Which feature of a shop's plan each screen belongs to (docs/design/chatbot.md § 1).
// The gateway refuses the routes anyway; this keeps the sidebar and the pages from
// offering what the plan lacks. Screens not listed (Dashboard, Settings, the owner area) are
// in every plan. A screen with several features is open with any of them. Longest prefix
// first: a trade-in draft is trade-in, a chat draft chat, other drafts catalog; the Drafts
// list is a catalog's or a chat's.
const SCREEN_FEATURES: [prefix: string, features: TenantFeature | TenantFeature[]][] = [
  ['/content-drafts/trade-in', 'trade_in'],
  ['/content-drafts/chat', 'chat'],
  ['/content-drafts/services', 'catalog'],
  ['/content-drafts/entities', 'catalog'],
  ['/content-drafts', ['catalog', 'chat', 'trade_in']],
  ['/entities', 'catalog'],
  ['/entity-types', 'catalog'],
  ['/entity-variants', 'catalog'],
  ['/entity-attributes', 'catalog'],
  ['/nodes', 'catalog'],
  ['/node-types', 'catalog'],
  ['/node-groups', 'catalog'],
  ['/services', 'catalog'],
  ['/service-templates', 'catalog'],
  ['/custom-fields', 'catalog'],
  ['/integrations', 'store_sync'],
  ['/trade-in', 'trade_in'],
  ['/chat', 'chat'],
];

/** The features a screen needs (any of them), or null when every plan has it */
export function featuresOfPath(pathname: string): TenantFeature[] | null {
  const match = SCREEN_FEATURES.find(
    ([prefix]) => pathname === prefix || pathname.startsWith(prefix + '/'),
  );
  return match ? [match[1]].flat() : null;
}

/** Whether the shop's plan opens this screen (an address's query is not part of it) */
export function planAllows(features: readonly TenantFeature[], href: string): boolean {
  const needed = featuresOfPath(href.split('?')[0]);
  return needed === null || needed.some((feature) => features.includes(feature));
}
