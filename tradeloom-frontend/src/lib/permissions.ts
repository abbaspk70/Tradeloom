import type { TenantFeature } from '@tradeloom/contracts';

// Who may see or do what (docs/design/dashboard-redesign.md → Gaps found in review, 3): one
// helper mirroring the gateway's @Roles and @RequiresFeature, asked by the menu and every
// moved screen, never `role === …` in a screen. A new role or rule is one change here and on
// the gateway.

export type Role = 'SUPER_ADMIN' | 'TENANT_ADMIN' | 'USER';

export interface Viewer {
  role: Role;
  features: readonly TenantFeature[];
}

type Roles = 'everyone' | 'admins' | 'owner';

interface Rule {
  roles: Roles;
  /** The plan must have one of these (none: every plan) */
  features?: readonly TenantFeature[];
}

const RULES = {
  'dashboard.view': { roles: 'everyone' },
  'settings.view': { roles: 'everyone' },
  // The shop's own settings: its emails, content guidelines and every API token (Staff read them, and see their own tokens)
  'settings.edit': { roles: 'admins' },
  'leads.view': { roles: 'everyone', features: ['chat'] },
  'chat.manage': { roles: 'admins', features: ['chat'] },
  'conversations.view': { roles: 'admins', features: ['chat'] },
  'unanswered.view': { roles: 'admins', features: ['chat'] },
  // The catalog's screens read for Staff too (the gateway's catalog controllers have no role)
  'catalog.view': { roles: 'everyone', features: ['catalog'] },
  'tradeIn.view': { roles: 'everyone', features: ['trade_in'] },
  'integrations.manage': { roles: 'admins', features: ['store_sync'] },
  'billing.manage': { roles: 'admins' },
  'team.manage': { roles: 'admins' },
  'owner.view': { roles: 'owner' },
} as const satisfies Record<string, Rule>;

export type Action = keyof typeof RULES | 'drafts.view';

export const isAdmin = (viewer: Viewer) => viewer.role === 'TENANT_ADMIN' || viewer.role === 'SUPER_ADMIN';

function roleAllows(viewer: Viewer, roles: Roles): boolean {
  if (roles === 'owner') return viewer.role === 'SUPER_ADMIN';
  if (roles === 'admins') return isAdmin(viewer);
  return true;
}

function featuresAllow(viewer: Viewer, features: readonly TenantFeature[] | undefined): boolean {
  return !features || features.some((feature) => viewer.features.includes(feature));
}

/** Whether the person may see or do this, by role and the shop's plan */
export function can(viewer: Viewer, action: Action): boolean {
  // Drafts: a catalog's and trade-in's change sets for everyone, the chat's for admins only
  if (action === 'drafts.view') {
    return viewer.features.includes('catalog') || viewer.features.includes('trade_in') || (viewer.features.includes('chat') && isAdmin(viewer));
  }
  const rule: Rule = RULES[action];
  return roleAllows(viewer, rule.roles) && featuresAllow(viewer, rule.features);
}

/** The person's role allows it and only the plan lacks it: what an admin sees as locked */
export function onlyPlanLacks(viewer: Viewer, action: Exclude<Action, 'drafts.view'>): boolean {
  const rule: Rule = RULES[action];
  return roleAllows(viewer, rule.roles) && !featuresAllow(viewer, rule.features);
}
