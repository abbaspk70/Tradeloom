import { SIMPLE_SERVICE_COLUMNS } from '@tradeloom/contracts';
import type { ChatSimpleService } from '@/types';

// The file's columns and its reading are shared with chat-service (the price list from a link)
export { SIMPLE_SERVICE_COLUMNS, readSimpleServiceCsv } from '@tradeloom/contracts';
export type { SimpleServiceCsvProblem, SimpleServiceCsvResult } from '@tradeloom/contracts';

/** The export: header labels and one row per service, prices with a decimal comma for a Swedish file */
export function simpleServiceCsv(services: ChatSimpleService[], decimalComma: boolean): { headers: string[]; rows: string[][] } {
  const price = (value: number | null) => (value == null ? '' : decimalComma ? String(value).replace('.', ',') : String(value));
  return {
    headers: SIMPLE_SERVICE_COLUMNS.map((column) => column.label),
    rows: services.map((service) => [
      service.name,
      service.category ?? '',
      price(service.price),
      price(service.priceTo),
      service.priceIsFrom ? 'yes' : 'no',
      service.duration ?? '',
      service.description ?? '',
      service.link ?? '',
      service.bookingLink ?? '',
    ]),
  };
}
