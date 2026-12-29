import type { BusinessProfile, TenantFeature } from '@/types';
import type { Messages } from '@/i18n/messages';

/**
 * One step of a dashboard checklist: done when its data is there. Its label and hint are
 * the messages `setupSteps.<text>`; a group's heading is `setupGroups.<group>`
 */
export type SetupStep = {
  key: string;
  text: keyof Messages['setupSteps'];
  href: string;
  done: boolean;
  group?: keyof Messages['setupGroups'];
};

/** How many of each the shop has; only the counts its plan's features need are read */
export type ShopSetupCounts = {
  entityTypes: number;
  entities: number;
  serviceTypes: number;
  services: number;
  pages: number;
  // Store connections switched on, and their first one (its page has the mappings)
  activeConnections: number;
  firstConnectionId: string | null;
  mappingSets: number;
  syncedRecords: number;
  tradeInQuestions: number;
  tradeInPrices: number;
  tradeInRequests: number;
};

export type ShopSetupState = {
  features: readonly TenantFeature[];
  profile: BusinessProfile | null;
  counts: ShopSetupCounts;
};

/** Business details are a step of the chat's checklist; without the chat they are this one's */
export const businessDetailsDone = (profile: BusinessProfile | null) => Boolean(profile?.name && (profile.email || profile.phone));

/**
 * The steps from a new shop to a working catalog, store sync and trade-in
 * (docs/design/onboarding.md OB2), grouped by the plan's features, in order
 */
export function shopSetupSteps({ features, profile, counts }: ShopSetupState): SetupStep[] {
  const steps: SetupStep[] = [];
  if (!features.includes('chat')) {
    steps.push({
      key: 'business',
      text: 'shopBusiness',
      href: '/settings',
      done: businessDetailsDone(profile),
    });
  }
  if (features.includes('catalog')) {
    const group = 'catalog' as const;
    steps.push(
      {
        key: 'entity-types',
        text: 'entityTypes',
        group,
        href: '/entity-types',
        done: counts.entityTypes > 0,
      },
      {
        key: 'entities',
        text: 'entities',
        group,
        href: '/entities',
        done: counts.entities > 0,
      },
      {
        key: 'service-types',
        text: 'serviceTypes',
        group,
        href: '/service-templates',
        done: counts.serviceTypes > 0,
      },
      {
        key: 'services',
        text: 'services',
        group,
        href: '/services',
        done: counts.services > 0,
      },
      {
        key: 'pages',
        text: 'pages',
        group,
        href: '/nodes',
        done: counts.pages > 0,
      },
    );
  }
  if (features.includes('store_sync')) {
    const group = 'store' as const;
    const connection = counts.firstConnectionId ? `/integrations/shopify/${counts.firstConnectionId}` : '/integrations';
    steps.push(
      {
        key: 'connect',
        text: 'connect',
        group,
        href: '/integrations',
        done: counts.activeConnections > 0,
      },
      {
        key: 'mappings',
        text: 'mappings',
        group,
        href: connection,
        done: counts.mappingSets > 0,
      },
      {
        key: 'first-sync',
        text: 'firstSync',
        group,
        href: connection,
        done: counts.syncedRecords > 0,
      },
    );
  }
  if (features.includes('trade_in')) {
    const group = 'tradeIn' as const;
    steps.push(
      {
        key: 'trade-in-questions',
        text: 'tradeInQuestions',
        group,
        href: '/trade-in?tab=questions',
        done: counts.tradeInQuestions > 0,
      },
      {
        key: 'trade-in-prices',
        text: 'tradeInPrices',
        group,
        href: '/trade-in?tab=prices',
        done: counts.tradeInPrices > 0,
      },
      {
        key: 'trade-in-request',
        text: 'tradeInRequest',
        group,
        href: '/trade-in',
        done: counts.tradeInRequests > 0,
      },
    );
  }
  return steps;
}
