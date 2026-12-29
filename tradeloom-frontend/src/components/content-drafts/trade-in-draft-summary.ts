import type { TradeInDraft } from '@/types';

type SummaryDraft = Pick<TradeInDraft, 'action' | 'view'>;

/** A trade-in set in totals; the screen words them (drafts.tradeIn) */
export interface TradeInTotals {
  /** Devices whose prices the set drafts (0: no price drafts) */
  pricedDevices: number;
  up: number;
  down: number;
  added: number;
  removed: number;
  /** Devices with drafted page texts */
  textDevices: number;
  /** The shared page templates are drafted */
  templates: boolean;
}

/**
 * A trade-in set's totals: devices with prices (up, down, added, removed), devices
 * with page texts, and the shared templates
 */
export function tradeInTotals(drafts: SummaryDraft[]): TradeInTotals {
  const priced = drafts.filter((draft) => draft.action === 'setTradeInPrices');
  const totals: TradeInTotals = {
    pricedDevices: priced.length,
    up: 0,
    down: 0,
    added: 0,
    removed: 0,
    textDevices: drafts.filter((draft) => draft.action === 'setTradeInPageText').length,
    templates: drafts.some((draft) => draft.action === 'setTradeInPageTemplates'),
  };
  for (const { view } of priced) {
    for (const row of view.rows) {
      if (row.before === null && row.after !== null) totals.added++;
      else if (row.before !== null && row.after === null) totals.removed++;
      else if (row.before !== null && row.after !== null && row.after > row.before) totals.up++;
      else if (row.before !== null && row.after !== null && row.after < row.before) totals.down++;
    }
  }
  return totals;
}

/** A price as shown in a row, in the reader's number format: none as a dash */
export const priceText = (price: number | null, localeTag: string) =>
  price === null ? '—' : price.toLocaleString(localeTag);
