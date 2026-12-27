import type { PriceMoveShop } from '@tradeloom/contracts';
import { dateText, paysText } from './billing-overview';

// Moving shops off a plan's earlier price (docs/design/billing.md § 2, B6d)

/** The shops a start would tell now: not told yet, and with a current price to move to */
export const toStart = (shops: readonly PriceMoveShop[]) =>
  shops.filter((shop) => shop.to !== null && shop.movesAt === null);

/** "395 kr a month → 495 kr a month (own price)" */
export function moveText(shop: PriceMoveShop): string {
  if (!shop.to) return `${paysText(shop.from)} → no current price in ${shop.from.currency}`;
  return `${paysText(shop.from)} → ${paysText(shop.to)}${shop.ownPrice ? ' (own price)' : ''}`;
}

/** "Moves on 9 Feb 2027", "Not told yet", or why it cannot move */
export function moveStateText(shop: PriceMoveShop): string {
  if (!shop.to) return 'Cannot move: give the plan a price in this currency and interval';
  return shop.movesAt ? `Told · moves on ${dateText(shop.movesAt)}` : 'Not told yet';
}
