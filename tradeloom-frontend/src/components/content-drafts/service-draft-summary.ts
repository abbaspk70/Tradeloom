import type { ServiceDraft } from '@/types';

/** What a service draft changes, one row per field: the value now and the drafted one */
export interface ChangeRow {
  field: string;
  label: string;
  current: unknown;
  value: unknown;
  /** Prices: the change in percent of the current price, when both are set */
  percent: number | null;
}

export const FIELD_LABEL: Record<string, string> = {
  sku: 'SKU',
  price: 'Price',
  priceIsFrom: 'Starting price',
  campaignPrice: 'Campaign price',
  campaignStartsAt: 'Campaign starts',
  campaignEndsAt: 'Campaign ends',
  availability: 'Availability',
  leadTimeDays: 'Lead time (days)',
  durationMinutes: 'Time (min)',
  durationMaxMinutes: 'Time up to (min)',
  seoTitle: 'SEO title',
  seoDescription: 'SEO description',
  descriptionHtml: 'Description',
  seoTitleTemplate: 'SEO title template',
  seoDescriptionTemplate: 'SEO description template',
  customFields: 'Custom fields',
  isActive: 'Active',
  description: 'Description',
  faq: 'FAQ',
  warrantyMonths: 'Warranty (months)',
};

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
        label: FIELD_LABEL[field] ?? field,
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

/** "3 new services" when the drafts create any */
export function newServicesText(drafts: ServiceDraft[]): string | null {
  const count = drafts.filter((draft) => draft.action === 'createService').length;
  if (count === 0) return null;
  return `${count} new ${count === 1 ? 'service' : 'services'}`;
}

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

export const formatPercent = (percent: number) =>
  `${percent > 0 ? '+' : percent < 0 ? '−' : '±'}${Math.abs(percent).toFixed(Math.abs(percent) < 10 ? 1 : 0)} %`;

export function priceSummaryText(summary: PriceSummary): string | null {
  if (summary.count === 0) return null;
  const parts = [`${summary.count} ${summary.count === 1 ? 'price' : 'prices'}`];
  const moves = [summary.up && `${summary.up} up`, summary.down && `${summary.down} down`].filter(Boolean);
  const text = moves.length ? `${parts[0]}: ${moves.join(', ')}` : parts[0];
  return summary.averagePercent === null ? text : `${text}, average ${formatPercent(summary.averagePercent)}`;
}
