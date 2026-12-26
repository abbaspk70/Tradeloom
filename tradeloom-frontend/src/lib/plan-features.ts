import type { TenantFeature } from '@tradeloom/contracts';

// Which feature of a shop's plan each screen belongs to (docs/design/chatbot.md § 1).
// The gateway refuses the routes anyway; this keeps the sidebar and the pages from
// offering what the plan lacks. Screens not listed (Dashboard, Settings, the owner area) are
// in every plan. Longest prefix first: a trade-in draft is trade-in, other drafts catalog.
const SCREEN_FEATURES: [prefix: string, feature: TenantFeature][] = [
  ['/content-drafts/trade-in', 'trade_in'],
  ['/content-drafts', 'catalog'],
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

/** The feature a screen needs, or null when every plan has it */
export function featureOfPath(pathname: string): TenantFeature | null {
  const match = SCREEN_FEATURES.find(
    ([prefix]) => pathname === prefix || pathname.startsWith(prefix + '/'),
  );
  return match ? match[1] : null;
}

/** Whether the shop's plan opens this screen */
export function planAllows(features: readonly TenantFeature[], pathname: string): boolean {
  const feature = featureOfPath(pathname);
  return feature === null || features.includes(feature);
}
