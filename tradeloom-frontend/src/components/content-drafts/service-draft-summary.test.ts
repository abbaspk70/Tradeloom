import { describe, expect, it } from 'vitest';
import type { ServiceDraft } from '@/types';
import { changeRows, formatPercent, priceSummary, priceSummaryText } from './service-draft-summary';

const draft = (
  changes: Record<string, unknown>,
  current: Record<string, unknown>,
  action: ServiceDraft['action'] = 'updateService',
): ServiceDraft =>
  ({
    action,
    payload: { action, serviceId: 's', changes },
    view: {
      target: 'x',
      entityName: null,
      serviceTypeName: null,
      optionLabel: null,
      current,
    },
  }) as unknown as ServiceDraft;

describe('changeRows', () => {
  it('lists each changed field with its current value, prices with a percent', () => {
    expect(changeRows(draft({ price: 1100, seoTitle: 'New' }, { price: 1000, seoTitle: null }))).toEqual([
      {
        field: 'price',
        label: 'Price',
        current: 1000,
        value: 1100,
        percent: 10,
      },
      {
        field: 'seoTitle',
        label: 'SEO title',
        current: null,
        value: 'New',
        percent: null,
      },
    ]);
  });

  it('has no percent for a price set for the first time or removed', () => {
    expect(changeRows(draft({ price: 500 }, { price: null }))[0].percent).toBeNull();
    expect(changeRows(draft({ price: null }, { price: 500 }))[0].percent).toBeNull();
  });
});

describe('priceSummary', () => {
  it('counts price changes up and down and averages them', () => {
    const summary = priceSummary([
      draft({ price: 1100 }, { price: 1000 }),
      draft({ price: 1300 }, { price: 1000 }),
      draft({ price: 900 }, { price: 1000 }),
      draft({ seoTitle: 'x' }, { seoTitle: null }),
      draft({ warrantyMonths: 12 }, { warrantyMonths: 6 }, 'updateServiceType'),
    ]);
    expect(summary).toEqual({ count: 3, up: 2, down: 1, averagePercent: 10 });
    expect(priceSummaryText(summary)).toBe('3 prices: 2 up, 1 down, average +10 %');
  });

  it('says nothing when the set changes no price', () => {
    expect(priceSummaryText(priceSummary([draft({ seoTitle: 'x' }, {})]))).toBeNull();
  });

  it('formats small changes with a decimal', () => {
    expect(formatPercent(4.5)).toBe('+4.5 %');
    expect(formatPercent(-12.4)).toBe('−12 %');
  });
});
