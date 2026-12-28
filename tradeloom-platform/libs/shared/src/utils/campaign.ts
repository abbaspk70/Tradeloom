// A repair's campaign: campaignPrice between campaignStartsAt and campaignEndsAt (no
// start = from now, no end = until removed). Prices may be Prisma Decimals.
type Price = number | { toString(): string } | null;

export interface CampaignSource {
  price: Price;
  campaignPrice: Price;
  campaignStartsAt: Date | null;
  campaignEndsAt: Date | null;
}

const toNumber = (price: Price): number | null =>
  price == null ? null : Number(price);

export function isCampaignActive(
  service: CampaignSource,
  at: Date = new Date(),
): boolean {
  return (
    service.campaignPrice != null &&
    (!service.campaignStartsAt || service.campaignStartsAt <= at) &&
    (!service.campaignEndsAt || at < service.campaignEndsAt)
  );
}

/**
 * The price a repair has at a moment: during a campaign the campaign price, with
 * the normal price as regularPrice and the campaign's end. A type, not an
 * interface: sync data must stay a Record.
 */
export type CurrentPrice = {
  price: number | null;
  // The normal price while a campaign runs, else null
  regularPrice: number | null;
  // ISO 8601; while a campaign with an end runs, else null
  campaignEndsAt: string | null;
};

export function currentPrice(
  service: CampaignSource,
  at: Date = new Date(),
): CurrentPrice {
  if (!isCampaignActive(service, at)) {
    return {
      price: toNumber(service.price),
      regularPrice: null,
      campaignEndsAt: null,
    };
  }
  return {
    price: toNumber(service.campaignPrice),
    regularPrice: toNumber(service.price),
    campaignEndsAt: service.campaignEndsAt?.toISOString() ?? null,
  };
}

/**
 * A whole percentage off a price, rounded to whole units (1 299 − 10 % = 1 169). Counted
 * in öre so a price with öre is not moved by float error (649.95 − 10 % = 584.955 → 585).
 */
export function percentOff(price: number, percent: number): number {
  return Math.round((Math.round(price * 100) * (100 - percent)) / 10_000);
}

/** The campaign's start and end still to come, when its price switches. */
export function campaignMoments(
  service: Pick<
    CampaignSource,
    'campaignPrice' | 'campaignStartsAt' | 'campaignEndsAt'
  >,
  now: Date = new Date(),
): Date[] {
  if (service.campaignPrice == null) return [];
  return [service.campaignStartsAt, service.campaignEndsAt].filter(
    (moment): moment is Date => moment != null && moment > now,
  );
}

/** A repair row as sync data lists it: its current price, without the campaign columns. */
export function withCurrentPrice<T extends CampaignSource>(
  row: T,
  at: Date = new Date(),
): Omit<T, keyof CampaignSource> & { price: number | null } {
  const listed: Record<string, unknown> = { ...(row as object) };
  delete listed.campaignPrice;
  delete listed.campaignStartsAt;
  delete listed.campaignEndsAt;
  return {
    ...(listed as Omit<T, keyof CampaignSource>),
    price: currentPrice(row, at).price,
  };
}
