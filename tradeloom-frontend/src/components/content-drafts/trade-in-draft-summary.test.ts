import { describe, expect, it } from 'vitest';
import type { TradeInDraft } from '@/types';
import { priceText, tradeInTotals } from './trade-in-draft-summary';

type Draft = Pick<TradeInDraft, 'action' | 'view'>;
const view = { entityName: 'x', parentPath: [], attributeName: null, rows: [], texts: [], faq: null, changedSince: false };
const draft = (rows: TradeInDraft['view']['rows']): Draft => ({
  action: 'setTradeInPrices',
  view: { ...view, attributeName: 'Storage', rows },
});
const none = { pricedDevices: 0, up: 0, down: 0, added: 0, removed: 0, textDevices: 0, templates: false };

describe('tradeInTotals', () => {
  it('counts prices up, down, new and removed across the devices', () => {
    expect(
      tradeInTotals([
        draft([
          { size: '128 GB', before: 1000, after: 900 },
          { size: '256 GB', before: 1200, after: 1300 },
        ]),
        draft([
          { size: '128 GB', before: null, after: 500 },
          { size: '256 GB', before: 700, after: null },
          { size: '512 GB', before: 800, after: 800 },
        ]),
      ]),
    ).toEqual({ ...none, pricedDevices: 2, up: 1, down: 1, added: 1, removed: 1 });
  });

  it('counts no moves when nothing changes', () => {
    expect(tradeInTotals([draft([{ size: null, before: 300, after: 300 }])])).toEqual({ ...none, pricedDevices: 1 });
  });

  it('counts page texts and the templates beside the prices', () => {
    const text: Draft = { action: 'setTradeInPageText', view };
    const templates: Draft = { action: 'setTradeInPageTemplates', view };
    expect(tradeInTotals([draft([{ size: null, before: 300, after: 250 }]), text, text, templates])).toEqual({
      ...none,
      pricedDevices: 1,
      down: 1,
      textDevices: 2,
      templates: true,
    });
  });
});

describe('priceText', () => {
  it('shows a price in the reader\'s format, none as a dash', () => {
    expect(priceText(1200, 'en-GB')).toBe('1,200');
    expect(priceText(null, 'sv-SE')).toBe('—');
  });
});
