import { describe, expect, it } from 'vitest';
import { shopSetupSteps, type ShopSetupCounts } from './setup-steps';

const empty: ShopSetupCounts = {
  entityTypes: 0,
  entities: 0,
  serviceTypes: 0,
  services: 0,
  pages: 0,
  activeConnections: 0,
  firstConnectionId: null,
  mappingSets: 0,
  syncedRecords: 0,
  tradeInQuestions: 0,
  tradeInPrices: 0,
  tradeInRequests: 0,
};
const profile = { name: 'Fix Shop', email: 'info@example.test', phone: null } as never;
const keys = (steps: { key: string }[]) => steps.map((step) => step.key);

describe('shopSetupSteps', () => {
  it('lists only the steps of the features the plan has, grouped, in order', () => {
    const steps = shopSetupSteps({ features: ['chat', 'catalog', 'store_sync', 'trade_in'], profile: null, counts: empty });
    expect(keys(steps)).toEqual([
      'entity-types',
      'entities',
      'service-types',
      'services',
      'pages',
      'connect',
      'mappings',
      'first-sync',
      'trade-in-questions',
      'trade-in-prices',
      'trade-in-request',
    ]);
    expect([...new Set(steps.map((step) => step.group))]).toEqual(['Catalog', 'Your store', 'Trade-in']);
    expect(steps.every((step) => !step.done)).toBe(true);
  });

  it('asks for business details when the chat checklist does not', () => {
    expect(keys(shopSetupSteps({ features: ['trade_in'], profile: null, counts: empty }))[0]).toBe('business');
    expect(shopSetupSteps({ features: ['trade_in'], profile, counts: empty })[0].done).toBe(true);
    expect(keys(shopSetupSteps({ features: ['chat', 'trade_in'], profile: null, counts: empty }))).not.toContain('business');
  });

  it('has no steps for a chat-only plan', () => {
    expect(shopSetupSteps({ features: ['chat'], profile: null, counts: empty })).toEqual([]);
  });

  it('marks each step done by its count', () => {
    const steps = shopSetupSteps({
      features: ['catalog', 'store_sync', 'trade_in'],
      profile,
      counts: { ...empty, entityTypes: 2, services: 5, activeConnections: 1, firstConnectionId: 'c1', tradeInRequests: 1 },
    });
    const done = steps.filter((step) => step.done).map((step) => step.key);
    expect(done).toEqual(['business', 'entity-types', 'services', 'connect', 'trade-in-request']);
  });

  it('links the mapping and sync steps to the connection once there is one', () => {
    const before = shopSetupSteps({ features: ['store_sync'], profile, counts: empty });
    expect(before.find((step) => step.key === 'mappings')?.href).toBe('/integrations');
    const after = shopSetupSteps({ features: ['store_sync'], profile, counts: { ...empty, firstConnectionId: 'c1' } });
    expect(after.find((step) => step.key === 'mappings')?.href).toBe('/integrations/shopify/c1');
    expect(after.find((step) => step.key === 'first-sync')?.href).toBe('/integrations/shopify/c1');
  });

  it('opens the trade-in tabs', () => {
    const steps = shopSetupSteps({ features: ['trade_in'], profile, counts: empty });
    expect(steps.find((step) => step.key === 'trade-in-prices')?.href).toBe('/trade-in?tab=prices');
  });
});
