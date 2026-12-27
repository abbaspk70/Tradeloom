import type { ChatSimpleService, SaveChatSimpleServiceData } from '@/types';

/** The service form's fields, as typed */
export interface SimpleServiceForm {
  name: string;
  category: string;
  price: string;
  priceIsFrom: boolean;
  priceTo: string;
  duration: string;
  description: string;
  link: string;
  bookingLink: string;
}

export const EMPTY_SIMPLE_SERVICE: SimpleServiceForm = {
  name: '',
  category: '',
  price: '',
  priceIsFrom: false,
  priceTo: '',
  duration: '',
  description: '',
  link: '',
  bookingLink: '',
};

export const toSimpleServiceForm = (service: ChatSimpleService): SimpleServiceForm => ({
  name: service.name,
  category: service.category ?? '',
  price: service.price == null ? '' : String(service.price),
  priceIsFrom: service.priceIsFrom,
  priceTo: service.priceTo == null ? '' : String(service.priceTo),
  duration: service.duration ?? '',
  description: service.description ?? '',
  link: service.link ?? '',
  bookingLink: service.bookingLink ?? '',
});

/**
 * A typed price as a number: spaces and a currency word are ignored, a comma is the decimal
 * mark ("1 990 kr", "499,50"); empty is no price (given after a look at the job); anything
 * else is undefined, so the form can say so.
 */
export function parsePrice(text: string): number | null | undefined {
  const cleaned = text.replace(/\s|kr|sek|:-/gi, '').replace(',', '.');
  if (cleaned === '') return null;
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return undefined;
  return Number(cleaned);
}

/** The form as the API takes it, or what is wrong with its prices */
export function simpleServiceData(form: SimpleServiceForm): { data: SaveChatSimpleServiceData } | { error: string } {
  const price = parsePrice(form.price);
  const priceTo = parsePrice(form.priceTo);
  if (price === undefined || priceTo === undefined) return { error: 'A price like 499 or 499,50' };
  if (priceTo != null && (price == null || priceTo <= price)) return { error: 'The range needs a price, and “to” above it' };
  return {
    data: {
      name: form.name.trim(),
      category: form.category.trim() || null,
      price,
      // A range is never "from"
      priceIsFrom: price != null && priceTo == null && form.priceIsFrom,
      priceTo,
      duration: form.duration.trim() || null,
      description: form.description.trim() || null,
      link: form.link.trim() || null,
      bookingLink: form.bookingLink.trim() || null,
    },
  };
}

/** How the list shows a price: "from 499", "500–900", "499" or after a look */
export function simplePriceText(service: Pick<ChatSimpleService, 'price' | 'priceIsFrom' | 'priceTo'>): string {
  if (service.price == null) return 'After a look';
  const amount = (value: number) => value.toLocaleString('sv-SE');
  if (service.priceTo != null) return `${amount(service.price)}–${amount(service.priceTo)}`;
  return `${service.priceIsFrom ? 'from ' : ''}${amount(service.price)}`;
}

/** The list by category, in the shop's order of first use; services without one last */
export function byCategory<T extends { category: string | null }>(services: T[]): { category: string | null; services: T[] }[] {
  const groups = new Map<string | null, T[]>();
  for (const service of services) {
    const key = service.category?.trim() || null;
    groups.set(key, [...(groups.get(key) ?? []), service]);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => (a === null ? 1 : b === null ? -1 : 0))
    .map(([category, list]) => ({ category, services: list }));
}
