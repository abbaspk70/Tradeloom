import type { ServiceDraft } from '@/types';

/** What a service draft changes, one row per field: the value now and the drafted one (labels: drafts.services.fields) */
export interface ChangeRow {
  field: string;
  current: unknown;
  value: unknown;
  /** Prices: the change in percent of the current price, when both are set */
  percent: number | null;
}

const PRICE_FIELDS = new Set(['price', 'campaignPrice']);

/** What a draft sets: an update's changes, a new service's fields */
export function draftedValues(draft: ServiceDraft): Record<string, unknown> {
  return draft.payload.action === 'createService' ? draft.payload.fields : draft.payload.changes;
}

/** A draft with its drafted values replaced (an admin's edit) */
export function withDraftedValues(draft: ServiceDraft, values: Record<string, unknown>): ServiceDraft['payload'] {
  return (
    draft.payload.action === 'createService'
      ? { ...draft.payload, fields: values }
      : { ...draft.payload, changes: values }
  ) as ServiceDraft['payload'];
}

export function changeRows(draft: ServiceDraft): ChangeRow[] {
  return Object.entries(draftedValues(draft))
    .filter(([, value]) => value !== undefined)
    .map(([field, value]) => {
      const current = draft.view.current[field] ?? null;
      return {
        field,
        current,
        value,
        percent: PRICE_FIELDS.has(field) ? percentChange(current, value) : null,
      };
    });
}

function percentChange(current: unknown, value: unknown): number | null {
  if (typeof current !== 'number' || typeof value !== 'number' || current === 0) return null;
  return ((value - current) / current) * 100;
}

/** How many new services the drafts create */
export const newServiceCount = (drafts: ServiceDraft[]): number =>
  drafts.filter((draft) => draft.action === 'createService').length;

export interface PriceSummary {
  /** Services whose price the set changes */
  count: number;
  up: number;
  down: number;
  /** The average change in percent, over the changes with a price before and after */
  averagePercent: number | null;
}

/** The set's price changes in totals: "42 prices: 38 up, 4 down, average +8 %" */
export function priceSummary(drafts: ServiceDraft[]): PriceSummary {
  const percents: number[] = [];
  let count = 0;
  let up = 0;
  let down = 0;
  for (const draft of drafts) {
    if (draft.action !== 'updateService') continue;
    const row = changeRows(draft).find((change) => change.field === 'price');
    if (!row) continue;
    count += 1;
    if (row.percent !== null) {
      percents.push(row.percent);
      if (row.percent > 0) up += 1;
      if (row.percent < 0) down += 1;
    }
  }
  return {
    count,
    up,
    down,
    averagePercent: percents.length ? percents.reduce((sum, p) => sum + p, 0) / percents.length : null,
  };
}

/** A change in percent with its sign, in the reader's number format: "+4.5 %", "−12 %" */
export const formatPercent = (percent: number, localeTag: string) =>
  `${percent > 0 ? '+' : percent < 0 ? '−' : '±'}${Math.abs(percent).toLocaleString(localeTag, {
    maximumFractionDigits: Math.abs(percent) < 10 ? 1 : 0,
  })} %`;
