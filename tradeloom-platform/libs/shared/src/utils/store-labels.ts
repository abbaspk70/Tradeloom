import type { Locale, Weekday } from '@tradeloom/contracts';

// The words of the labels Tradeloom sends to a store, per BusinessProfile.locale
interface StoreLabels {
  warranty: (months: number) => string;
  noWarranty: string;
  // Repair time units, smallest first: minutes, hours, days
  units: [Unit, Unit, Unit];
  inStock: string;
  onOrder: string;
  onOrderDays: (days: number) => string;
  unavailable: string;
  // Before the lowest of several prices: "från 1 290 kr"
  from: string;
  // Opening hours: "Måndag – Fredag: 10:00 – 18:00", "Söndag: Stängt"
  weekdays: Record<Weekday, string>;
  closed: string;
}

interface Unit {
  minutes: number;
  one: string;
  many: string;
}

export const STORE_LABELS: Record<Locale, StoreLabels> = {
  'sv-SE': {
    warranty: (months) =>
      months === 1 ? '1 månads garanti' : `${months} månaders garanti`,
    noWarranty: 'Ingen garanti',
    units: [
      { minutes: 1, one: 'min', many: 'min' },
      { minutes: 60, one: 'timme', many: 'timmar' },
      { minutes: 24 * 60, one: 'dag', many: 'dagar' },
    ],
    inStock: 'I lager',
    onOrder: 'Beställs',
    onOrderDays: (days) => `Beställs, ${days} ${days === 1 ? 'dag' : 'dagar'}`,
    unavailable: 'Ej tillgänglig',
    from: 'från',
    weekdays: {
      monday: 'Måndag',
      tuesday: 'Tisdag',
      wednesday: 'Onsdag',
      thursday: 'Torsdag',
      friday: 'Fredag',
      saturday: 'Lördag',
      sunday: 'Söndag',
    },
    closed: 'Stängt',
  },
  'en-GB': {
    warranty: (months) =>
      months === 1 ? '1 month’s warranty' : `${months} months’ warranty`,
    noWarranty: 'No warranty',
    units: [
      { minutes: 1, one: 'min', many: 'min' },
      { minutes: 60, one: 'hour', many: 'hours' },
      { minutes: 24 * 60, one: 'day', many: 'days' },
    ],
    inStock: 'In stock',
    onOrder: 'On order',
    onOrderDays: (days) => `On order, ${days} ${days === 1 ? 'day' : 'days'}`,
    unavailable: 'Unavailable',
    from: 'from',
    weekdays: {
      monday: 'Monday',
      tuesday: 'Tuesday',
      wednesday: 'Wednesday',
      thursday: 'Thursday',
      friday: 'Friday',
      saturday: 'Saturday',
      sunday: 'Sunday',
    },
    closed: 'Closed',
  },
};

const fractionDigits = (value: number) => (Number.isInteger(value) ? 0 : 2);

/** A number in the locale's way: "1 299" and "99,50" in Swedish, "1,299" in English. */
export function formatPrice(price: number, locale: Locale): string {
  const digits = fractionDigits(price);
  return price.toLocaleString(locale, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

/** A price with its currency: "1 290 kr", "SEK 1,290", "€99.50". */
export function formatMoney(
  price: number,
  locale: Locale,
  currency: string,
): string {
  const digits = fractionDigits(price);
  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency,
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    }).format(price);
  } catch {
    // A stored value that is no currency code (written before it was checked)
    return `${formatPrice(price, locale)} ${currency}`;
  }
}
