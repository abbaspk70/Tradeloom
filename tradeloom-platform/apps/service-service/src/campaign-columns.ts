import { apiError } from '@app/shared';
import { BadRequestException } from '@nestjs/common';

export interface CampaignFields {
  campaignPrice?: number | null;
  campaignStartsAt?: string | null;
  campaignEndsAt?: string | null;
}

interface StoredCampaign {
  campaignStartsAt: Date | null;
  campaignEndsAt: Date | null;
}

const toDate = (iso: string | null): Date | null =>
  iso ? new Date(iso) : null;

/**
 * The campaign columns a create, update or import writes: only those it sends
 * (null clears). The campaign must end after it starts, counting the stored dates
 * the request leaves as they are.
 */
export function campaignColumns(
  fields: CampaignFields,
  stored?: StoredCampaign | null,
) {
  const startsAt =
    fields.campaignStartsAt !== undefined
      ? toDate(fields.campaignStartsAt)
      : (stored?.campaignStartsAt ?? null);
  const endsAt =
    fields.campaignEndsAt !== undefined
      ? toDate(fields.campaignEndsAt)
      : (stored?.campaignEndsAt ?? null);
  if (startsAt && endsAt && endsAt <= startsAt) {
    throw new BadRequestException(apiError('campaignEndBeforeStart'));
  }
  return {
    ...(fields.campaignPrice !== undefined && {
      campaignPrice: fields.campaignPrice,
    }),
    ...(fields.campaignStartsAt !== undefined && {
      campaignStartsAt: startsAt,
    }),
    ...(fields.campaignEndsAt !== undefined && { campaignEndsAt: endsAt }),
  };
}

// A price as stored (Prisma Decimal), sent (number) or absent
type Amount = number | { toString(): string } | null | undefined;

/**
 * Why a campaign would not make the service cheaper, or null when it does (or when
 * there is no price or no campaign). Callers pass the values the write leaves: sent
 * ones over stored ones.
 */
export function campaignNotBelowPrice(
  price: Amount,
  campaignPrice: Amount,
): string | null {
  if (price == null || campaignPrice == null) return null;
  const regular = Number(price.toString());
  const campaign = Number(campaignPrice.toString());
  return campaign < regular
    ? null
    : `The campaign price (${campaign}) must be below the price (${regular})`;
}

/** campaignNotBelowPrice as a 400 */
export function assertCampaignBelowPrice(
  price: Amount,
  campaignPrice: Amount,
): void {
  if (!campaignNotBelowPrice(price, campaignPrice)) return;
  throw new BadRequestException(
    apiError('campaignNotBelowPrice', {
      campaign: Number(campaignPrice!.toString()),
      price: Number(price!.toString()),
    }),
  );
}
