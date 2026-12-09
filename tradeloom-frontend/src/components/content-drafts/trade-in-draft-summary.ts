import type { TradeInDraft } from '@/types';

/** One line for a trade-in set: devices, prices up and down, prices added and removed */
export function tradeInTotalsText(drafts: Pick<TradeInDraft, 'view'>[]): string {
  let up = 0;
  let down = 0;
  let added = 0;
  let removed = 0;
  for (const { view } of drafts) {
    for (const row of view.rows) {
      if (row.before === null && row.after !== null) added++;
      else if (row.before !== null && row.after === null) removed++;
      else if (row.before !== null && row.after !== null && row.after > row.before) up++;
      else if (row.before !== null && row.after !== null && row.after < row.before) down++;
    }
  }
  const devices = `${drafts.length} ${drafts.length === 1 ? 'device' : 'devices'}`;
  const parts = [up && `${up} up`, down && `${down} down`, added && `${added} new`, removed && `${removed} removed`].filter(
    Boolean,
  );
  return parts.length > 0 ? `${devices} · prices: ${parts.join(', ')}` : `${devices} · no price changes`;
}

/** A price as shown in a row: none as a dash */
export const priceText = (price: number | null) => (price === null ? '—' : price.toLocaleString('sv-SE'));
