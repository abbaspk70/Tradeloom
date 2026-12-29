import { describe, expect, it } from 'vitest';
import { fromEditFields, toEditFields } from './draft-edit';

describe('toEditFields / fromEditFields', () => {
  it('gives each drafted value its editor and returns the same changes', () => {
    const changes = {
      seoTitle: 'iPhone 15 skal',
      descriptionHtml: '<p>Kort</p>',
      price: 1199,
      campaignPrice: null,
      isActive: false,
      customFields: { symptoms: ['Laddar inte'] },
    };
    const fields = toEditFields(changes);
    expect(fields.map((field) => [field.field, field.kind])).toEqual([
      ['seoTitle', 'text'],
      ['descriptionHtml', 'longText'],
      ['price', 'number'],
      ['campaignPrice', 'number'],
      ['isActive', 'boolean'],
      ['customFields', 'json'],
    ]);
    expect(fromEditFields(fields)).toEqual({ changes, error: null });
  });

  it('reads edited numbers with a decimal comma; an empty number clears it', () => {
    const fields = toEditFields({ price: 1000, campaignPrice: 900 }).map((field) => ({
      ...field,
      text: field.field === 'price' ? '1099,5' : '',
    }));
    expect(fromEditFields(fields)).toEqual({ changes: { price: 1099.5, campaignPrice: null }, error: null });
  });

  it('refuses a number or JSON that does not parse', () => {
    const [price] = toEditFields({ price: 1 });
    expect(fromEditFields([{ ...price, text: 'abc' }]).error).toEqual({ key: 'notNumber', field: 'price' });
    const [faq] = toEditFields({ faq: [] });
    expect(fromEditFields([{ ...faq, text: '[{' }]).error).toEqual({ key: 'notJson', field: 'faq' });
  });

  it('keeps an emptied text as empty text', () => {
    const [title] = toEditFields({ title: 'Rubrik' });
    expect(fromEditFields([{ ...title, text: '' }])).toEqual({ changes: { title: '' }, error: null });
  });
});
