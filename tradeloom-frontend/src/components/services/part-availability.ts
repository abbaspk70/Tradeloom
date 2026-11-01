import type { PartAvailability } from '@/types';

/** Admin labels for a repair's part availability (the store gets its own Swedish text). */
export const PART_AVAILABILITY_LABELS: Record<PartAvailability, string> = {
  in_stock: 'In stock',
  order: 'Ordered on demand',
  unavailable: 'Unavailable',
};

export const PART_AVAILABILITY_OPTIONS = (Object.keys(PART_AVAILABILITY_LABELS) as PartAvailability[]).map(
  (value) => ({ value, label: PART_AVAILABILITY_LABELS[value] }),
);

/** A typed whole number, or null when the field is empty. */
export const toOptionalInt = (value: string): number | null => {
  const parsed = Number.parseInt(value, 10);
  return Number.isNaN(parsed) ? null : parsed;
};
