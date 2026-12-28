// The shop's prices have two decimals (Decimal(10,2)); as JavaScript numbers 0.1 + 0.2
// is not 0.3, so sums are counted in whole hundredths (öre, cents) and turned back once
// (root CLAUDE.md → Standard Practice → Money).

/** The sum of prices with up to two decimals, exact */
export function sumMoney(values: Iterable<number>): number {
  let hundredths = 0;
  for (const value of values) hundredths += Math.round(value * 100);
  return hundredths / 100;
}
