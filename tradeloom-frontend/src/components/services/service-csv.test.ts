import { describe, expect, it } from 'vitest';
import type { CustomField, Service } from '@/types';
import { serviceExportValue, toServiceImportRow } from './service-csv';

const base = { name: 'Skärmbyte', serviceTemplate: 'Skärmbyte', entity: 'iPhone 15' };

describe('toServiceImportRow', () => {
  it('reads prices with a decimal comma', () => {
    expect(toServiceImportRow({ ...base, price: '1499,50' }, 0).price).toBe(1499.5);
    expect(toServiceImportRow({ ...base, price: '999' }, 0).price).toBe(999);
  });

  it('keeps the stored value for empty cells', () => {
    const row = toServiceImportRow({ ...base, price: ' ', isActive: '' }, 0);
    expect(row.price).toBeUndefined();
    expect(row.isActive).toBeUndefined();
  });

  it('refuses an unreadable price instead of clearing it', () => {
    expect(() => toServiceImportRow({ ...base, price: 'gratis' }, 3)).toThrow('Row 5: Price "gratis" is not a price');
  });

  it('reads Active as yes or no, also in Swedish, and refuses anything else', () => {
    expect(toServiceImportRow({ ...base, isActive: 'Ja' }, 0).isActive).toBe(true);
    expect(toServiceImportRow({ ...base, isActive: 'false' }, 0).isActive).toBe(false);
    expect(toServiceImportRow({ ...base, isActive: '0' }, 0).isActive).toBe(false);
    expect(toServiceImportRow({ ...base, priceIsFrom: 'ja' }, 0).priceIsFrom).toBe(true);
    expect(toServiceImportRow({ ...base, priceIsFrom: '' }, 0).priceIsFrom).toBeUndefined();
    expect(() => toServiceImportRow({ ...base, isActive: 'aktiv' }, 0)).toThrow('Row 2: Active "aktiv" is not yes or no');
  });

  it('checks ids, numbers, availability and dates with the row number', () => {
    expect(() => toServiceImportRow({ ...base, id: 'abc' }, 0)).toThrow('Row 2: ID "abc" is not a service id');
    expect(() => toServiceImportRow({ ...base, leadTimeDays: '2.5' }, 0)).toThrow('is not a whole number');
    expect(() => toServiceImportRow({ ...base, availability: 'maybe' }, 0)).toThrow('Row 2: Availability "maybe" is not one of in_stock, order, unavailable');
    expect(() => toServiceImportRow({ ...base, campaignEndsAt: 'soon' }, 0)).toThrow('is not a date');
    const row = toServiceImportRow({ ...base, availability: 'Order', leadTimeDays: '3', campaignStartsAt: '2026-12-01' }, 0);
    expect(row.availability).toBe('order');
    expect(row.leadTimeDays).toBe(3);
    expect(row.campaignStartsAt).toBe(new Date('2026-12-01T00:00').toISOString());
  });

  it('clears a value for a "-" cell and keeps it for an empty one', () => {
    const row = toServiceImportRow(
      { ...base, sku: ' - ', price: '-', entityVariant: '-', leadTimeDays: '-', campaignPrice: '-', campaignEndsAt: '-', seoTitle: '-', 'custom.faults': '-' },
      0,
      [{ key: 'faults', label: 'Faults', type: 'textList' }] as CustomField[],
    );
    expect(row).toMatchObject({
      sku: null, price: null, entityVariant: null, leadTimeDays: null, campaignPrice: null,
      campaignEndsAt: null, seoTitle: null, customFields: { faults: null },
    });
    expect(toServiceImportRow({ ...base, sku: '' }, 0).sku).toBe('');
    expect(toServiceImportRow(base, 0).seoTitle).toBeUndefined();
  });

  it('sends no image: services show their entity\'s', () => {
    expect(toServiceImportRow({ ...base, image: 'https://cdn.example.com/a.jpg' }, 0)).not.toHaveProperty('image');
  });

  it('reads custom field columns and reports a bad cell with its row', () => {
    const fields = [
      { key: 'faults', label: 'Faults', type: 'textList' },
      { key: 'parts', label: 'Parts', type: 'number' },
    ] as CustomField[];
    expect(toServiceImportRow({ ...base, 'custom.faults': 'a | b' }, 0, fields).customFields).toEqual({ faults: ['a', 'b'] });
    expect(toServiceImportRow(base, 0, fields).customFields).toBeUndefined();
    expect(() => toServiceImportRow({ ...base, 'custom.parts': 'x' }, 0, fields)).toThrow('Row 2: Parts "x" is not a number');
  });
});

describe('serviceExportValue', () => {
  const service = {
    id: 's1',
    name: 'Skärmbyte',
    price: '1499.5',
    isActive: false,
    sku: null,
    serviceOption: { label: 'Original' },
    customFields: { faults: ['a', 'b'] },
  } as unknown as Service;

  it('writes each column as the import reads it', () => {
    expect(serviceExportValue(service, 'price')).toBe('1499.5');
    expect(serviceExportValue(service, 'isActive')).toBe('false');
    expect(serviceExportValue(service, 'sku')).toBe('');
    expect(serviceExportValue(service, 'serviceVariant')).toBe('Original');
    expect(serviceExportValue(service, 'custom.faults')).toBe('a | b');
  });
});
