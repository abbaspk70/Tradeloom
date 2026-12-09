import { describe, expect, it } from 'vitest';
import type { ServiceDraft } from '@/types';
import {
  changeRows,
  formatPercent,
  newServicesText,
  priceSummary,
  priceSummaryText,
  withDraftedValues,
} from './service-draft-summary';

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

describe('new services', () => {
  const newService = (fields: Record<string, unknown>) =>
    ({
      action: 'createService',
      payload: { action: 'createService', entityId: 'e', serviceTemplateId: 't', serviceOptionId: 'o', fields },
      view: { target: 'iPhone 17 Skärmbyte Original', entityName: null, serviceTypeName: null, optionLabel: null, current: {} },
    }) as unknown as ServiceDraft;

  it('lists the fields a new service gets, with nothing now', () => {
    expect(changeRows(newService({ price: 2499, sku: 'rep17' }))).toEqual([
      { field: 'price', label: 'Price', current: null, value: 2499, percent: null },
      { field: 'sku', label: 'SKU', current: null, value: 'rep17', percent: null },
    ]);
  });

  it('counts new services apart from price changes', () => {
    const drafts = [newService({ price: 2499 }), newService({}), draft({ price: 1100 }, { price: 1000 })];
    expect(newServicesText(drafts)).toBe('2 new services');
    expect(priceSummary(drafts).count).toBe(1);
    expect(newServicesText([draft({ price: 1 }, { price: 2 })])).toBeNull();
  });

  it('puts an edit back where the draft keeps its values', () => {
    expect(withDraftedValues(newService({ price: 1 }), { price: 2 })).toMatchObject({ fields: { price: 2 } });
    expect(withDraftedValues(draft({ price: 1 }, {}), { price: 2 })).toMatchObject({ changes: { price: 2 } });
  });
});
