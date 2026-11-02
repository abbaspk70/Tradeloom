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
    throw new BadRequestException('The campaign must end after it starts');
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
