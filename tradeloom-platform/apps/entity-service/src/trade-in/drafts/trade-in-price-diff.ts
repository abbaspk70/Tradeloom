import { draftMessage } from '@app/shared';
import type { TradeInDraftView, TradeInPriceList } from '@app/shared';

/** A change of more than this share of the old price gets a warning */
const LARGE_CHANGE = 0.25;

/** Whether two price lists are the same prices, in any order */
export function samePrices(a: TradeInPriceList, b: TradeInPriceList): boolean {
  if (a.length !== b.length) return false;
  const priceOf = new Map(a.map((row) => [row.attributeValueId, row.price]));
  return b.every((row) => priceOf.get(row.attributeValueId) === row.price);
}

/**
 * The rows the Drafts screen shows: every size priced before or after, in the trade-in
 * attribute's order (sizes it no longer has last), with the old and new price.
 */
export function priceRows(
  before: TradeInPriceList,
  after: TradeInPriceList,
  sizes: { id: string; label: string }[],
): TradeInDraftView['rows'] {
  const beforeOf = new Map(
    before.map((row) => [row.attributeValueId, row.price]),
  );
  const afterOf = new Map(
    after.map((row) => [row.attributeValueId, row.price]),
  );
  const ids = new Set([...beforeOf.keys(), ...afterOf.keys()]);
  const order = new Map(sizes.map((size, index) => [size.id, index]));
  const rank = (id: string | null) =>
    id === null ? -1 : (order.get(id) ?? sizes.length);
  return [...ids]
    .sort((x, y) => rank(x) - rank(y))
    .map((id) => ({
      size:
        id === null
          ? null
          : (sizes.find((size) => size.id === id)?.label ?? 'Unknown size'),
      before: beforeOf.get(id) ?? null,
      after: afterOf.get(id) ?? null,
    }));
}

/** What the reviewer should notice: no change, removed prices, large changes */
export function priceWarnings(rows: TradeInDraftView['rows']): string[] {
  const label = (size: string | null) => size ?? 'the one price';
  if (rows.every((row) => row.before === row.after)) {
    return ['Same prices as now: approving changes nothing'];
  }
  if (rows.every((row) => row.after === null)) {
    return [
      'Removes every trade-in price: the device leaves the store’s trade-in',
    ];
  }
  const warnings: string[] = [];
  const removed = rows.filter(
    (row) => row.before !== null && row.after === null,
  );
  if (removed.length > 0) {
    warnings.push(
      draftMessage('pricesRemovedFor', {
        sizes: removed.map((row) => label(row.size)).join(', '),
      }),
    );
  }
  for (const row of rows) {
    if (row.before === null || row.after === null || row.before === 0) continue;
    const change = (row.after - row.before) / row.before;
    if (Math.abs(change) > LARGE_CHANGE) {
      const percent = Math.round(change * 100);
      warnings.push(
        draftMessage('sizePriceChange', {
          size: label(row.size),
          before: String(row.before),
          after: String(row.after),
          percent: `${percent > 0 ? '+' : ''}${percent}`,
        }),
      );
    }
  }
  return warnings;
}
