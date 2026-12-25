import type { ChatSimpleService, SaveChatSimpleServiceData } from '@/types';

/** The service form's fields, as typed */
export interface SimpleServiceForm {
  name: string;
  price: string;
  priceIsFrom: boolean;
  duration: string;
  description: string;
  link: string;
}

export const EMPTY_SIMPLE_SERVICE: SimpleServiceForm = {
  name: '',
  price: '',
  priceIsFrom: false,
  duration: '',
  description: '',
  link: '',
};

export const toSimpleServiceForm = (service: ChatSimpleService): SimpleServiceForm => ({
  name: service.name,
  price: service.price == null ? '' : String(service.price),
  priceIsFrom: service.priceIsFrom,
  duration: service.duration ?? '',
  description: service.description ?? '',
  link: service.link ?? '',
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

/** The form as the API takes it; null for an unreadable price */
export function simpleServiceData(form: SimpleServiceForm): SaveChatSimpleServiceData | null {
  const price = parsePrice(form.price);
  if (price === undefined) return null;
  return {
    name: form.name.trim(),
    price,
    priceIsFrom: price != null && form.priceIsFrom,
    duration: form.duration.trim() || null,
    description: form.description.trim() || null,
    link: form.link.trim() || null,
  };
}
