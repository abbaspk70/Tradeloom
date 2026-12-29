import { describe, expect, it } from 'vitest';
import { parseTradeInPricesCSV, tradeInPricesToCSV } from './trade-in-csv';

describe('tradeInPricesToCSV', () => {
  it('writes one row per device and size, read back by the import', () => {
    const csv = tradeInPricesToCSV([
      {
        id: 'p1',
        entity: { id: 'e1', name: 'iPhone 15', slug: 'iphone-15' },
        attributeValue: { id: 'v1', value: '128', label: '128 GB' },
        price: 4200,
      },
      { id: 'p2', entity: { id: 'e2', name: 'Watch', slug: 'watch' }, attributeValue: null, price: 900.5 },
    ]);
    expect(csv.split('\n')[0]).toBe('"entity_id","entity_slug","entity","storage","price"');
    // The import reads the export back as it was
    expect(parseTradeInPricesCSV(csv).rows).toEqual([
      { entity: 'e1', storage: '128 GB', price: 4200 },
      { entity: 'e2', storage: '', price: 900.5 },
    ]);
  });
});

describe('parseTradeInPricesCSV', () => {
  it('reads the export back, with the id first, and a "-" price as removal', () => {
    const { rows, lineOf } = parseTradeInPricesCSV(
      'entity_id,entity_slug,entity,storage,price\ne1,iphone-15,iPhone 15,128 GB,4200\ne1,iphone-15,iPhone 15,256 GB,-\n',
    );
    expect(rows).toEqual([
      { entity: 'e1', storage: '128 GB', price: 4200 },
      { entity: 'e1', storage: '256 GB', price: null },
    ]);
    expect(lineOf).toEqual([2, 3]);
  });

  it('takes a file with only a name column, Swedish separators and decimals', () => {
    const { rows } = parseTradeInPricesCSV('entity;storage;price\niPhone 15;128 GB;4 200,50\n');
    expect(rows).toEqual([{ entity: 'iPhone 15', storage: '128 GB', price: 4200.5 }]);
  });

  it('skips an empty price and blank lines, and stops on a bad price', () => {
    expect(parseTradeInPricesCSV('entity,price\niPhone 15,\n,\n').rows).toEqual([]);
    expect(() => parseTradeInPricesCSV('entity,price\niPhone 15,abc\n')).toThrow('Row 2: price "abc" is not a price');
    expect(() => parseTradeInPricesCSV('entity,storage\niPhone 15,128\n')).toThrow('The CSV needs a price column');
  });
});
