import { SaveChatSimpleServiceSchema } from '@tradeloom/contracts';
import { z } from 'zod';
import { addContractIssues } from '@/lib/form-contract';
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

/** What is wrong with a form's prices: the messages chat.simpleServices.errors.<key> */
export type SimplePriceError = 'priceUnreadable' | 'rangeInvalid';

/** The form as the API takes it, or what is wrong with its prices */
export function simpleServiceData(form: SimpleServiceForm): { data: SaveChatSimpleServiceData } | { error: SimplePriceError } {
  const price = parsePrice(form.price);
  const priceTo = parsePrice(form.priceTo);
  if (price === undefined || priceTo === undefined) return { error: 'priceUnreadable' };
  if (priceTo != null && (price == null || priceTo <= price)) return { error: 'rangeInvalid' };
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

/**
 * The service form's schema (ui-rules.md → 5): the typed prices are read first (their own
 * messages, `priceError` gives the reader's text), then the request is checked by the
 * contract the gateway uses, each issue on its field
 */
export const simpleServiceFormSchema = (priceError: (error: SimplePriceError) => string) =>
  z
    .object({
      name: z.string(),
      category: z.string(),
      price: z.string(),
      priceIsFrom: z.boolean(),
      priceTo: z.string(),
      duration: z.string(),
      description: z.string(),
      link: z.string(),
      bookingLink: z.string(),
    } satisfies Record<keyof SimpleServiceForm, z.ZodType>)
    .superRefine((form, ctx) => {
      const checked = simpleServiceData(form);
      if ('error' in checked) {
        // An unreadable price is on the field that has it; a wrong range on "to"
        const field = checked.error === 'priceUnreadable' && parsePrice(form.price) === undefined ? 'price' : 'priceTo';
        ctx.addIssue({ code: 'custom', path: [field], message: priceError(checked.error) });
        return;
      }
      addContractIssues(SaveChatSimpleServiceSchema, checked.data, ctx);
    });

/**
 * How the list shows a price ("from 499", "500–900", "499" or after a look): a message key
 * (chat.simpleServices.price.<key>) with the amounts written for the reader's locale
 */
export type SimplePrice =
  | { key: 'afterLook'; values: Record<string, never> }
  | { key: 'range'; values: { from: string; to: string } }
  | { key: 'from' | 'exact'; values: { amount: string } };

export function simplePrice(
  service: Pick<ChatSimpleService, 'price' | 'priceIsFrom' | 'priceTo'>,
  locale: string,
): SimplePrice {
  if (service.price == null) return { key: 'afterLook', values: {} };
  const amount = (value: number) => value.toLocaleString(locale);
  if (service.priceTo != null) return { key: 'range', values: { from: amount(service.price), to: amount(service.priceTo) } };
  return { key: service.priceIsFrom ? 'from' : 'exact', values: { amount: amount(service.price) } };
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
