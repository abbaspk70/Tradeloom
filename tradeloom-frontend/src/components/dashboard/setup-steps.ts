import type { BusinessProfile, TenantFeature } from '@/types';

/** One step of a dashboard checklist: done when its data is there */
export type SetupStep = { key: string; label: string; hint: string; href: string; done: boolean; group?: string };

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
      label: 'Add your business details',
      hint: 'Your name, email and phone: emails and the store use them.',
      href: '/settings',
      done: businessDetailsDone(profile),
    });
  }
  if (features.includes('catalog')) {
    const group = 'Catalog';
    steps.push(
      {
        key: 'entity-types',
        group,
        label: 'Add your entity types',
        hint: 'The kinds of things you work with, and how they nest.',
        href: '/entity-types',
        done: counts.entityTypes > 0,
      },
      {
        key: 'entities',
        group,
        label: 'Add your entities',
        hint: 'One by one, or import a CSV file.',
        href: '/entities',
        done: counts.entities > 0,
      },
      {
        key: 'service-types',
        group,
        label: 'Add your service types',
        hint: 'What you offer, with its options.',
        href: '/service-templates',
        done: counts.serviceTypes > 0,
      },
      {
        key: 'services',
        group,
        label: 'Add your services and prices',
        hint: 'A service type for an entity, with its price; generate or import many at once.',
        href: '/services',
        done: counts.services > 0,
      },
      {
        key: 'pages',
        group,
        label: 'Add your pages',
        hint: 'The pages your store shows, built from your entities and services.',
        href: '/nodes',
        done: counts.pages > 0,
      },
    );
  }
  if (features.includes('store_sync')) {
    const group = 'Your store';
    const connection = counts.firstConnectionId ? `/integrations/shopify/${counts.firstConnectionId}` : '/integrations';
    steps.push(
      {
        key: 'connect',
        group,
        label: 'Connect your store',
        hint: 'Integrations: add your Shopify store.',
        href: '/integrations',
        done: counts.activeConnections > 0,
      },
      {
        key: 'mappings',
        group,
        label: 'Choose what goes where in the store',
        hint: 'Mapping sets: which of your fields fill which store fields.',
        href: connection,
        done: counts.mappingSets > 0,
      },
      {
        key: 'first-sync',
        group,
        label: 'Send your data to the store',
        hint: 'Sync one record first and check it in the store.',
        href: connection,
        done: counts.syncedRecords > 0,
      },
    );
  }
  if (features.includes('trade_in')) {
    const group = 'Trade-in';
    steps.push(
      {
        key: 'trade-in-questions',
        group,
        label: 'Add your trade-in questions',
        hint: 'What the customer answers, and what each answer takes off the price.',
        href: '/trade-in?tab=questions',
        done: counts.tradeInQuestions > 0,
      },
      {
        key: 'trade-in-prices',
        group,
        label: 'Add your base prices',
        hint: 'What you pay for each entity in top condition; import a CSV file for many.',
        href: '/trade-in?tab=prices',
        done: counts.tradeInPrices > 0,
      },
      {
        key: 'trade-in-request',
        group,
        label: 'Take your first trade-in request',
        hint: 'Done when a customer sends one from your store.',
        href: '/trade-in',
        done: counts.tradeInRequests > 0,
      },
    );
  }
  return steps;
}
