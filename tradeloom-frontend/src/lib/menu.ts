import type { OfferedPlan, TenantFeature } from '@tradeloom/contracts';
import type { Messages } from '@/i18n/messages';
import { can, isAdmin, onlyPlanLacks, type Action, type Viewer } from './permissions';

// The one menu definition (docs/design/dashboard-redesign.md → Foundations 4, Menu
// arrangement): groups by use, each item naming what it needs through can(). The sidebar,
// the phone's bottom bar and its Mer sheet are all built from it; no screen hides menu items
// itself. Addresses never change, only positions.

export type NavLabel = keyof Messages['nav'];
export type MenuIcon =
  | 'home'
  | 'leads'
  | 'conversations'
  | 'unanswered'
  | 'drafts'
  | 'chatbot'
  | 'services'
  | 'entities'
  | 'pages'
  | 'tradeIn'
  | 'integrations'
  | 'settings'
  | 'signups'
  | 'shops'
  | 'demos'
  | 'plans'
  | 'billing';
export type MenuBadge = 'newLeads' | 'pendingDrafts';
export type MenuGroupId = 'daily' | 'knowledge' | 'webShop' | 'owner';

interface ItemDef {
  id: string;
  label: NavLabel;
  href: string;
  icon: MenuIcon;
  action: Action;
  badge?: MenuBadge;
  /** A catalog screen's setup pages, listed under it until the screen moves and they become its tabs */
  setup?: { label: NavLabel; href: string }[];
}

interface GroupDef {
  id: MenuGroupId;
  /** No heading for the first group */
  label: NavLabel | null;
  items: ItemDef[];
}

const GROUPS: GroupDef[] = [
  {
    id: 'daily',
    label: null,
    items: [
      { id: 'home', label: 'dashboard', href: '/dashboard', icon: 'home', action: 'dashboard.view' },
      { id: 'leads', label: 'leads', href: '/chat/leads', icon: 'leads', action: 'leads.view', badge: 'newLeads' },
      { id: 'conversations', label: 'conversations', href: '/chat/conversations', icon: 'conversations', action: 'conversations.view' },
      { id: 'unanswered', label: 'unanswered', href: '/chat/unanswered', icon: 'unanswered', action: 'unanswered.view' },
      { id: 'drafts', label: 'drafts', href: '/content-drafts', icon: 'drafts', action: 'drafts.view', badge: 'pendingDrafts' },
    ],
  },
  {
    id: 'knowledge',
    label: 'groupKnowledge',
    items: [
      { id: 'chatbot', label: 'chatbot', href: '/chat', icon: 'chatbot', action: 'chat.manage' },
      {
        id: 'services',
        label: 'services',
        href: '/services',
        icon: 'services',
        action: 'catalog.view',
        setup: [
          { label: 'serviceTypes', href: '/service-templates' },
          { label: 'customFields', href: '/custom-fields' },
        ],
      },
      {
        id: 'entities',
        label: 'entities',
        href: '/entities',
        icon: 'entities',
        action: 'catalog.view',
        setup: [
          { label: 'entityTypes', href: '/entity-types' },
          { label: 'variants', href: '/entity-variants' },
          { label: 'attributes', href: '/entity-attributes' },
        ],
      },
      {
        id: 'pages',
        label: 'pages',
        href: '/nodes',
        icon: 'pages',
        action: 'catalog.view',
        setup: [
          { label: 'pageTypes', href: '/node-types' },
          { label: 'pageGroups', href: '/node-groups' },
        ],
      },
      { id: 'tradeIn', label: 'tradeIn', href: '/trade-in', icon: 'tradeIn', action: 'tradeIn.view' },
    ],
  },
  {
    id: 'webShop',
    label: 'groupWebShop',
    items: [{ id: 'integrations', label: 'integrations', href: '/integrations', icon: 'integrations', action: 'integrations.manage' }],
  },
  {
    id: 'owner',
    label: 'tradeloom',
    items: [
      { id: 'signups', label: 'signups', href: '/owner/signups', icon: 'signups', action: 'owner.view' },
      { id: 'shops', label: 'shops', href: '/owner/shops', icon: 'shops', action: 'owner.view' },
      { id: 'demos', label: 'demos', href: '/owner/demos', icon: 'demos', action: 'owner.view' },
      { id: 'plans', label: 'plans', href: '/owner/plans', icon: 'plans', action: 'owner.view' },
      { id: 'billing', label: 'billing', href: '/owner/billing', icon: 'billing', action: 'owner.view' },
    ],
  },
];

/** Settings, in the menu's foot beside the person and the shop */
export const SETTINGS_ITEM = { id: 'settings', label: 'settings', href: '/settings', icon: 'settings' } as const satisfies Omit<ItemDef, 'action'>;

/**
 * A part an admin's plan lacks, shown locked (gap 6): one item per feature, at the place of
 * the items it would open. It links to the feature's main screen, which shows what the part
 * does and how to get it.
 */
const LOCKABLE: { feature: TenantFeature; action: Exclude<Action, 'drafts.view'>; group: MenuGroupId; item: Omit<ItemDef, 'action'> }[] = [
  { feature: 'chat', action: 'chat.manage', group: 'knowledge', item: { id: 'chatbot', label: 'chatbot', href: '/chat', icon: 'chatbot' } },
  { feature: 'catalog', action: 'catalog.view', group: 'knowledge', item: { id: 'catalog', label: 'lockedCatalog', href: '/services', icon: 'services' } },
  { feature: 'trade_in', action: 'tradeIn.view', group: 'knowledge', item: { id: 'tradeIn', label: 'tradeIn', href: '/trade-in', icon: 'tradeIn' } },
  { feature: 'store_sync', action: 'integrations.manage', group: 'webShop', item: { id: 'integrations', label: 'integrations', href: '/integrations', icon: 'integrations' } },
];

/** How a locked part is had: the first offered plan with it ("Ingår i Chat Pro"), else by talking to us */
export type LockOffer = { kind: 'plan'; planName: string } | { kind: 'contact' };

export function lockOffer(feature: TenantFeature, offeredPlans: readonly OfferedPlan[]): LockOffer {
  const plan = offeredPlans.find((candidate) => candidate.features.includes(feature));
  return plan ? { kind: 'plan', planName: plan.name } : { kind: 'contact' };
}

export interface MenuItem extends Omit<ItemDef, 'action'> {
  /** What opening it needs; a locked item has none */
  action?: Action;
  /** Set when the plan lacks the part: the item is shown locked */
  locked?: { feature: TenantFeature; offer: LockOffer };
}

export interface MenuGroup {
  id: MenuGroupId;
  label: NavLabel | null;
  items: MenuItem[];
}

/** The menu this person sees: the items they may open, and for admins the parts their plan lacks */
export function buildMenu(viewer: Viewer, offeredPlans: readonly OfferedPlan[]): MenuGroup[] {
  const lockedHere = isAdmin(viewer) ? LOCKABLE.filter((lockable) => onlyPlanLacks(viewer, lockable.action)) : [];
  return GROUPS.map((group) => {
    const items: MenuItem[] = group.items.filter((item) => can(viewer, item.action));
    for (const lockable of lockedHere.filter((candidate) => candidate.group === group.id)) {
      items.push({ ...lockable.item, locked: { feature: lockable.feature, offer: lockOffer(lockable.feature, offeredPlans) } });
    }
    return { id: group.id, label: group.label, items };
  }).filter((group) => group.items.length > 0);
}

/** Whether an address is on a menu address (its query is not part of where it goes) */
const isOn = (pathname: string, href: string) => {
  const path = href.split('?')[0];
  return pathname === path || pathname.startsWith(`${path}/`);
};

/** The item and setup page the address is on: the longest match, so /chat/leads is not also /chat */
export function activeHref(groups: readonly MenuGroup[], pathname: string): string | null {
  const hrefs = groups.flatMap((group) => group.items.flatMap((item) => [item.href, ...(item.setup ?? []).map((page) => page.href)]));
  hrefs.push(SETTINGS_ITEM.href);
  return hrefs.filter((href) => isOn(pathname, href)).sort((a, b) => b.length - a.length)[0] ?? null;
}

/** The menu item an address belongs to (its own or one of its setup pages) */
export function activeItemId(groups: readonly MenuGroup[], pathname: string): string | null {
  const href = activeHref(groups, pathname);
  if (!href) return null;
  if (href === SETTINGS_ITEM.href) return SETTINGS_ITEM.id;
  const item = groups.flatMap((group) => group.items).find((candidate) => candidate.href === href || candidate.setup?.some((page) => page.href === href));
  return item?.id ?? null;
}

/** The phone's bottom bar (foundation 5): the first three daily items; Mer opens the rest */
export function phoneBarItems(groups: readonly MenuGroup[]): MenuItem[] {
  return (groups.find((group) => group.id === 'daily')?.items ?? []).filter((item) => !item.locked).slice(0, 3);
}
