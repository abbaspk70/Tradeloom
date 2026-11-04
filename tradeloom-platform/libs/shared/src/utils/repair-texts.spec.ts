import {
  repairPlaceholderValues,
  repairTexts,
  type RepairTextsSource,
} from './repair-texts';

const values = repairPlaceholderValues({
  name: 'iPhone 15 Skärmbyte Original',
  price: 1299,
  variantLabel: 'Original',
  warrantyLabel: '12 månaders garanti',
  durationLabel: '45 min',
  entity: { name: 'iPhone 15 & Plus' },
  entityVariant: null,
  serviceTemplate: { name: 'Skärmbyte' },
});

const repair = (
  overrides: Partial<RepairTextsSource> = {},
  template: Partial<RepairTextsSource['serviceTemplate']> = {},
): RepairTextsSource => ({
  serviceOption: { description: 'Originaldel till {entity_name}' },
  seoTitle: null,
  seoDescription: null,
  customFields: {},
  ...overrides,
  serviceTemplate: {
    description: {
      html_template: '<p>{variant_name} skärm för <b>{entity_name}</b></p>',
      placeholders: ['variant_name', 'entity_name'],
    },
    seoTitleTemplate: '{template_name} {entity_name} – {price} kr',
    seoDescriptionTemplate: null,
    customFields: {},
    faq: [
      {
        question: 'Hur lång tid tar det för {entity_name}?',
        answer: '<p>Cirka {duration} för {entity_name}.</p>',
      },
    ],
    ...template,
  },
});

describe('repairPlaceholderValues', () => {
  it('formats the price and leaves missing values empty', () => {
    // Swedish grouping: a non-breaking space
    expect(values.price).toBe('1\u00a0299');
    expect(values.entity_variant_name).toBe('');
    expect(repairPlaceholderValues({ name: 'x' }).price).toBe('');
    expect(repairPlaceholderValues({ name: 'x', price: 99.5 }).price).toBe(
      '99,50',
    );
  });

  it('formats the type’s lowest price as price_from', () => {
    expect(
      repairPlaceholderValues({ name: 'x', priceFrom: 799 }).price_from,
    ).toBe('799');
    expect(
      repairPlaceholderValues({ name: 'x', priceFrom: null }).price_from,
    ).toBe('');
  });
});

describe('repairTexts', () => {
  it('fills the description (escaped), the part type, the SEO template and the FAQ', () => {
    expect(repairTexts(repair(), values)).toEqual({
      descriptionHtml: '<p>Original skärm för <b>iPhone 15 &amp; Plus</b></p>',
      partDescription: 'Originaldel till iPhone 15 & Plus',
      seoTitle: 'Skärmbyte iPhone 15 & Plus – 1\u00a0299 kr',
      seoDescription: null,
      customFields: {},
      // The answer is HTML: its values are escaped, the question's are not
      faq: [
        {
          question: 'Hur lång tid tar det för iPhone 15 & Plus?',
          answer: '<p>Cirka 45 min för iPhone 15 &amp; Plus.</p>',
        },
      ],
    });
  });

  it('keeps the repair’s own SEO texts over the template', () => {
    const texts = repairTexts(
      repair({ seoTitle: 'Egen titel', seoDescription: 'Egen text' }),
      values,
    );
    expect([texts.seoTitle, texts.seoDescription]).toEqual([
      'Egen titel',
      'Egen text',
    ]);
  });

  it('fills custom text values, the repair’s over the type’s', () => {
    const texts = repairTexts(
      repair(
        { customFields: { note: 'Klar på {duration}' } },
        { customFields: { symptoms: ['Sprucken {entity_name}'], parts: 2 } },
      ),
      values,
    );
    expect(texts.customFields).toEqual({
      symptoms: ['Sprucken iPhone 15 & Plus'],
      parts: 2,
      note: 'Klar på 45 min',
    });
  });

  it('sends empty texts when nothing is set', () => {
    const texts = repairTexts(
      repair(
        { serviceOption: { description: null } },
        { description: {}, seoTitleTemplate: null },
      ),
      values,
    );
    expect([
      texts.descriptionHtml,
      texts.partDescription,
      texts.seoTitle,
    ]).toEqual(['', '', null]);
  });
});
