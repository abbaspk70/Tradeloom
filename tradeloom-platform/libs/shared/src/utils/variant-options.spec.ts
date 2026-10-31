import {
  compareServicesForSync,
  variantOptionLabel,
  variantOptionPosition,
} from './variant-options';

const arraySchema = {
  options: [
    { key: 'base', label: 'Base', position: 1 },
    { key: 'pro', label: 'Pro', position: 2 },
    { key: 'bare' },
  ],
};
const objectSchema = {
  options: { base: { label: 'Base', position: 1 }, old: { Label: 'Old' } },
};

describe('variantOptionLabel', () => {
  it('reads the label from both schema formats', () => {
    expect(variantOptionLabel('pro', arraySchema)).toBe('Pro');
    expect(variantOptionLabel('base', objectSchema)).toBe('Base');
    expect(variantOptionLabel('old', objectSchema)).toBe('Old');
  });

  it('falls back to the key, and to "" without one', () => {
    expect(variantOptionLabel('bare', arraySchema)).toBe('bare');
    expect(variantOptionLabel('missing', objectSchema)).toBe('missing');
    expect(variantOptionLabel('x', null)).toBe('x');
    expect(variantOptionLabel('x', { options: 'nonsense' })).toBe('x');
    expect(variantOptionLabel(null, arraySchema)).toBe('');
  });
});

describe('variantOptionPosition', () => {
  it('reads the position from both schema formats, 0 when unknown', () => {
    expect(variantOptionPosition('pro', arraySchema)).toBe(2);
    expect(variantOptionPosition('base', objectSchema)).toBe(1);
    expect(variantOptionPosition('bare', arraySchema)).toBe(0);
    expect(variantOptionPosition('x', undefined)).toBe(0);
    expect(variantOptionPosition(undefined, arraySchema)).toBe(0);
  });
});

describe('compareServicesForSync', () => {
  it('orders by template position, then variant position, both descending', () => {
    const template = (position: number) => ({
      position,
      variantSchema: arraySchema,
    });
    const services = [
      { id: 'a', variantKey: 'base', serviceTemplate: template(1) },
      { id: 'b', variantKey: 'pro', serviceTemplate: template(1) },
      { id: 'c', variantKey: 'base', serviceTemplate: template(5) },
      { id: 'd', variantKey: null, serviceTemplate: null },
    ];
    expect(services.sort(compareServicesForSync).map((s) => s.id)).toEqual([
      'c',
      'b',
      'a',
      'd',
    ]);
  });
});
