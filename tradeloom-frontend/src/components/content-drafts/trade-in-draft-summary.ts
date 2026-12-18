import type { TradeInDraft } from '@/types';

type SummaryDraft = Pick<TradeInDraft, 'action' | 'view'>;

/**
 * One line for a trade-in set: devices with prices (up, down, added, removed), devices
 * with page texts, and the shared templates
 */
export function tradeInTotalsText(drafts: SummaryDraft[]): string {
  const priced = drafts.filter((draft) => draft.action === 'setTradeInPrices');
  const texts = drafts.filter((draft) => draft.action === 'setTradeInPageText').length;
  const parts = [
    priced.length > 0 && priceTotalsText(priced),
    texts > 0 && `page texts of ${texts} ${texts === 1 ? 'device' : 'devices'}`,
    drafts.some((draft) => draft.action === 'setTradeInPageTemplates') && 'the page templates of every device',
  ].filter(Boolean);
  return parts.join(' · ');
}

function priceTotalsText(drafts: SummaryDraft[]): string {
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
