import { describe, expect, it } from 'vitest';
import type { TradeInDraft } from '@/types';
import { tradeInTotalsText } from './trade-in-draft-summary';

const draft = (rows: TradeInDraft['view']['rows']) =>
  ({ view: { entityName: 'x', parentPath: [], attributeName: 'Storage', rows, changedSince: false } }) as Pick<
    TradeInDraft,
    'view'
  >;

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
});
