import { describe, expect, it } from 'vitest';
import { CONTRACT_MESSAGES } from '@tradeloom/contracts';
import { readSimpleServiceCsv, simpleServiceCsv } from './simple-service-csv';

const service = {
  id: 's1',
  name: 'Däckbyte',
  category: 'Däck',
  price: 499.5,
  priceIsFrom: true,
  priceTo: null,
  duration: '30 min',
  description: null,
  link: 'https://shop.example/dack',
  bookingLink: null,
  createdAt: '2026-12-27T10:00:00.000Z',
  updatedAt: '2026-12-27T10:00:00.000Z',
};

describe('simpleServiceCsv', () => {
  it('writes every column, a decimal comma for a Swedish file', () => {
    const { headers, rows } = simpleServiceCsv([service], true);
    expect(headers).toEqual(['Service', 'Category', 'Price', 'Price to', 'From price', 'Time', 'Description', 'Link', 'Booking link']);
    expect(rows).toEqual([['Däckbyte', 'Däck', '499,5', '', 'yes', '30 min', '', 'https://shop.example/dack', '']]);
    expect(simpleServiceCsv([{ ...service, price: 500.5, priceTo: 900, priceIsFrom: false }], false).rows[0].slice(2, 5)).toEqual([
      '500.5',
      '900',
      'no',
    ]);
  });

  it('reads back what it wrote', () => {
    const { headers, rows } = simpleServiceCsv([service], true);
    expect(readSimpleServiceCsv([headers, ...rows])).toEqual({
      rows: [
        {
          name: 'Däckbyte',
          category: 'Däck',
          price: 499.5,
          priceIsFrom: true,
          priceTo: null,
          duration: '30 min',
          description: null,
          link: 'https://shop.example/dack',
          bookingLink: null,
        },
      ],
      errors: [],
    });
  });
});

describe('readSimpleServiceCsv', () => {
  it('reads Swedish headers in any order, prices with spaces and kr, skipping empty lines', () => {
    const result = readSimpleServiceCsv([
      ['Pris', 'Tjänst', 'Frånpris'],
      ['1 990 kr', 'Skärmbyte', 'ja'],
      ['', '', ''],
      ['', 'Felsökning', ''],
    ]);
    expect(result.errors).toEqual([]);
    expect(result.rows).toEqual([
      { name: 'Skärmbyte', category: null, price: 1990, priceIsFrom: true, priceTo: null, duration: null, description: null, link: null, bookingLink: null },
      // No price: given after a look, so never "from"
      { name: 'Felsökning', category: null, price: null, priceIsFrom: false, priceTo: null, duration: null, description: null, link: null, bookingLink: null },
    ]);
  });

  it('reads a category and a range in Swedish, a range never “from”', () => {
    const result = readSimpleServiceCsv([
      ['Tjänst', 'Kategori', 'Pris', 'Pris till', 'Frånpris'],
      ['Skärmbyte', 'Skärm', '500', '900', 'ja'],
      ['Batteribyte', 'Batteri', '900', '500', ''],
    ]);
    expect(result.rows).toEqual([
      { name: 'Skärmbyte', category: 'Skärm', price: 500, priceIsFrom: false, priceTo: 900, duration: null, description: null, link: null, bookingLink: null },
    ]);
    expect(result.errors).toEqual([{ problem: 'invalid', row: 3, column: 'Price to', message: CONTRACT_MESSAGES.aboveThePrice }]);
  });

  it('names the spreadsheet row of each error', () => {
    const result = readSimpleServiceCsv([
      ['Service', 'Price', 'From price', 'Link'],
      ['A', 'cheap', '', ''],
      ['B', '100', 'maybe', ''],
      ['', '100', '', ''],
      ['C', '100', '', 'http://shop.example'],
      ['D', '100', '', ''],
    ]);
    expect(result.errors).toEqual([
      { problem: 'notANumber', row: 2, value: 'cheap' },
      { problem: 'notYesNo', row: 3, value: 'maybe' },
      { problem: 'isEmpty', row: 4, column: 'Service' },
      { problem: 'needsHttps', row: 5, column: 'Link' },
    ]);
    expect(result.rows.map((row) => row.name)).toEqual(['D']);
  });

  it('needs a Service column and at least one service', () => {
    expect(readSimpleServiceCsv([['Price'], ['100']]).errors).toEqual([{ problem: 'noServiceColumn' }]);
    expect(readSimpleServiceCsv([['Service']]).errors).toEqual([{ problem: 'noServices' }]);
  });
});

describe('readSimpleServiceCsv: a booking link', () => {
  it('reads Bokningslänk, https only', () => {
    const result = readSimpleServiceCsv([
      ['Tjänst', 'Bokningslänk'],
      ['Däckbyte', 'https://boka.example/dack'],
      ['Felsökning', 'http://boka.example/fel'],
    ]);
    expect(result.rows[0].bookingLink).toBe('https://boka.example/dack');
    expect(result.errors).toEqual([{ problem: 'needsHttps', row: 3, column: 'Booking link' }]);
  });
});
