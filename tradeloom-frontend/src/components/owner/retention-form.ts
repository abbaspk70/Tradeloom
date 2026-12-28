import type { RetentionSettings, SaveRetentionSettingsData, UpcomingShopDeletion } from '@/types';

/** The four periods as the form edits them: text, empty for never */
export type RetentionForm = Record<keyof SaveRetentionSettingsData, string>;

/** Each period's field, its unit and its limit (as the API checks them) */
export const RETENTION_FIELDS: {
  field: keyof SaveRetentionSettingsData;
  label: string;
  unit: 'days' | 'months';
  max: number;
  required: boolean;
  help: string;
}[] = [
  {
    field: 'rejectedSignupDays',
    label: 'Delete a rejected signup after',
    unit: 'days',
    max: 365,
    required: false,
    help: 'Counted from the rejection: the shop and its people go.',
  },
  {
    field: 'endedShopMonths',
    label: 'Delete an ended shop after',
    unit: 'months',
    max: 120,
    required: false,
    help: "Counted from when its plan ended: the whole shop and all its data go. Its payments stay for the books. The plan's ended email names the day.",
  },
  {
    field: 'tradeInClosedMonths',
    label: "Erase a trade-in customer's details after",
    unit: 'months',
    max: 120,
    required: true,
    help: 'Counted from when the request was paid or returned: name, contact details, address, payout details and notes.',
  },
  {
    field: 'tradeInOpenMonths',
    label: 'Erase a trade-in request never closed after',
    unit: 'months',
    max: 120,
    required: false,
    help: 'Counted from its last change.',
  },
];

export function retentionForm(settings: RetentionSettings): RetentionForm {
  const text = (value: number | null) => (value === null ? '' : String(value));
  return {
    rejectedSignupDays: text(settings.rejectedSignupDays),
    endedShopMonths: text(settings.endedShopMonths),
    tradeInClosedMonths: text(settings.tradeInClosedMonths),
    tradeInOpenMonths: text(settings.tradeInOpenMonths),
  };
}

/** The form as the API takes it, or what is wrong with it */
export function retentionFromForm(
  form: RetentionForm,
): { data: SaveRetentionSettingsData } | { error: string } {
  const data: Partial<Record<keyof SaveRetentionSettingsData, number | null>> = {};
  for (const { field, label, unit, max, required } of RETENTION_FIELDS) {
    const value = form[field].trim();
    if (value === '') {
      if (required) return { error: `${label}: a number of ${unit} is needed` };
      data[field] = null;
      continue;
    }
    const number = Number(value);
    if (!/^\d+$/.test(value) || number < 1 || number > max) {
      return { error: `${label}: a whole number of ${unit} from 1 to ${max}, or empty for never` };
    }
    data[field] = number;
  }
  return { data: data as SaveRetentionSettingsData };
}

// The shop's clock, as @app/shared shop-time.ts (until shops have their own time zone)
const SHOP_TIME_ZONE = 'Europe/Stockholm';

const REASON_TEXT: Record<UpcomingShopDeletion['reason'], string> = {
  rejected_signup: 'Rejected signup',
  ended_shop: 'Plan ended',
};

/** One coming deletion: why, and when (one already due goes at the next run) */
export function deletionText(shop: UpcomingShopDeletion, now: Date = new Date()): { reason: string; when: string } {
  const at = new Date(shop.deletesAt);
  return {
    reason: REASON_TEXT[shop.reason],
    when:
      at <= now
        ? 'At the next run (within 6 hours)'
        : at.toLocaleString('en-GB', {
            day: 'numeric',
            month: 'short',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
            timeZone: SHOP_TIME_ZONE,
          }),
  };
}
