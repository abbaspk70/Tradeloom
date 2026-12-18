import { describe, expect, it } from 'vitest';
import type { TradeInDraft } from '@/types';
import { tradeInTotalsText } from './trade-in-draft-summary';

type Draft = Pick<TradeInDraft, 'action' | 'view'>;
const view = { entityName: 'x', parentPath: [], attributeName: null, rows: [], texts: [], faq: null, changedSince: false };
const draft = (rows: TradeInDraft['view']['rows']): Draft => ({
  action: 'setTradeInPrices',
  view: { ...view, attributeName: 'Storage', rows },
});

describe('tradeInTotalsText', () => {
  it('counts prices up, down, new and removed across the devices', () => {
    expect(
      tradeInTotalsText([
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
    ).toBe('2 devices · prices: 1 up, 1 down, 1 new, 1 removed');
  });

  it('says when nothing changes', () => {
    expect(tradeInTotalsText([draft([{ size: null, before: 300, after: 300 }])])).toBe(
      '1 device · no price changes',
    );
  });

  it('names page texts and the templates beside the prices', () => {
    const text: Draft = { action: 'setTradeInPageText', view };
    const templates: Draft = { action: 'setTradeInPageTemplates', view };
    expect(tradeInTotalsText([draft([{ size: null, before: 300, after: 250 }]), text, text, templates])).toBe(
      '1 device · prices: 1 down · page texts of 2 devices · the page templates of every device',
    );
    expect(tradeInTotalsText([text])).toBe('page texts of 1 device');
  });
});
