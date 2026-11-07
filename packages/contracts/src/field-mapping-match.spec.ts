import { matchSourceField } from './field-mapping-match';

const sources = [
  'id',
  'name',
  'slug',
  'children',
  'descriptionHtml',
  'seoTitle',
  'seoDescription',
  'priceFrom',
  'repairCount',
  'jsonLd',
  'entity.id',
  'entity.name',
  'parent.name',
  'nodeType.description',
  'customFields.warranty',
  'entity.attributes.model_numbers',
  'children[].id',
  'children[].slug',
  'children[].handle',
];

describe('matchSourceField', () => {
  it.each([
    ['fields.price_from', 'priceFrom'],
    ['fields.repair_count', 'repairCount'],
    ['fields.json_ld', 'jsonLd'],
    ['fields.seo_title', 'seoTitle'],
    ['metafields.custom.seo_description', 'seoDescription'],
    ['fields.name', 'name'],
    ['fields.entity_name', 'entity.name'],
    ['fields.warranty', 'customFields.warranty'],
    ['fields.model_numbers', 'entity.attributes.model_numbers'],
    ['title', undefined],
  ])('%s → %s', (target, source) => {
    expect(matchSourceField(target, sources)).toBe(source);
  });

  it('matches a related record’s field only by its whole key', () => {
    // nodeType.description is the type's text, not the page's
    expect(matchSourceField('fields.description', sources)).toBeUndefined();
  });

  it('never matches a list field', () => {
    expect(matchSourceField('fields.handle', sources)).toBeUndefined();
  });

  it.each([
    ['fields.children', 'children[].id'],
    ['fields.entity', 'entity.id'],
    ['fields.parent_category', undefined],
  ])('reference %s → %s', (target, source) => {
    expect(matchSourceField(target, sources, { reference: true })).toBe(source);
  });
});
