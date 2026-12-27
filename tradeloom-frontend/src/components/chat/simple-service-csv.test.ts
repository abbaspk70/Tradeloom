import { describe, expect, it } from 'vitest';
import { readSimpleServiceCsv, simpleServiceCsv } from './simple-service-csv';

const service = {
  id: 's1',
  name: 'Däckbyte',
  price: 499.5,
  priceIsFrom: true,
  duration: '30 min',
  description: null,
  link: 'https://shop.example/dack',
  createdAt: '2026-12-27T10:00:00.000Z',
  updatedAt: '2026-12-27T10:00:00.000Z',
};

describe('simpleServiceCsv', () => {
  it('writes every column, a decimal comma for a Swedish file', () => {
    const { headers, rows } = simpleServiceCsv([service], true);
    expect(headers).toEqual(['Service', 'Price', 'From price', 'Time', 'Description', 'Link']);
    expect(rows).toEqual([['Däckbyte', '499,5', 'yes', '30 min', '', 'https://shop.example/dack']]);
    expect(simpleServiceCsv([{ ...service, price: null, priceIsFrom: false }], false).rows[0].slice(1, 3)).toEqual(['', 'no']);
  });

  it('reads back what it wrote', () => {
    const { headers, rows } = simpleServiceCsv([service], true);
    expect(readSimpleServiceCsv([headers, ...rows])).toEqual({
      rows: [{ name: 'Däckbyte', price: 499.5, priceIsFrom: true, duration: '30 min', description: null, link: 'https://shop.example/dack' }],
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
      { name: 'Skärmbyte', price: 1990, priceIsFrom: true, duration: null, description: null, link: null },
      // No price: given after a look, so never "from"
      { name: 'Felsökning', price: null, priceIsFrom: false, duration: null, description: null, link: null },
    ]);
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
      'Row 2: the price “cheap” is not a number like 499 or 499,50',
      'Row 3: From price “maybe” is not yes or no',
      'Row 4: Service is empty',
      'Row 5: Link must be a full https:// address',
    ]);
    expect(result.rows.map((row) => row.name)).toEqual(['D']);
  });

  it('needs a Service column and at least one service', () => {
    expect(readSimpleServiceCsv([['Price'], ['100']]).errors[0]).toMatch(/needs a Service column/);
    expect(readSimpleServiceCsv([['Service']]).errors).toEqual(['The file has no services']);
  });
});
