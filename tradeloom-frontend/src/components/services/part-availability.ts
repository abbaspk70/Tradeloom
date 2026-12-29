import { useTranslations } from 'use-intl';
import type { PartAvailability } from '@/types';

/** A service's part availability, in the order the screens list it (the store gets its own Swedish text). */
export const PART_AVAILABILITIES: PartAvailability[] = ['in_stock', 'order', 'unavailable'];

/** Each availability's name in the reader's language, and the list for a select. */
export function usePartAvailability() {
  const t = useTranslations('services.availability');
  const label = (value: PartAvailability) => t(value);
  return { label, options: PART_AVAILABILITIES.map((value) => ({ value, label: label(value) })) };
}

/** A typed whole number, or null when the field is empty. */
export const toOptionalInt = (value: string): number | null => {
  const parsed = Number.parseInt(value, 10);
  return Number.isNaN(parsed) ? null : parsed;
};
