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
  descriptionHtml: null,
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

  it('says "från" in price_from only when the type’s options differ in price', () => {
    const priceFrom = (priceFrom: number | null, priceTo: number | null) =>
      repairPlaceholderValues({ name: 'x', priceFrom, priceTo }).price_from;
    expect(priceFrom(1290, 3690)).toBe('från 1\u00a0290\u00a0kr');
    expect(priceFrom(2400, 2400)).toBe('2\u00a0400\u00a0kr');
    expect(priceFrom(null, null)).toBe('');
  });

  it('says "från" in price and price_from for a starting price', () => {
    const from = repairPlaceholderValues({
      name: 'x',
      price: 1990,
      priceIsFrom: true,
      priceFrom: 1990,
      priceTo: 1990,
    });
    expect(from.price).toBe('från 1\u00a0990');
    expect(from.price_from).toBe('från 1\u00a0990\u00a0kr');
    expect(
      repairTexts(
        repair(),
        repairPlaceholderValues({
          name: 'x',
          price: 1990,
          priceIsFrom: true,
          entity: { name: 'MacBook' },
          serviceTemplate: { name: 'Skärmbyte' },
        }),
      ).seoTitle,
    ).toBe('Skärmbyte MacBook – från 1\u00a0990 kr');
  });

  it('formats prices in the shop’s language and the repair’s currency', () => {
    const english = repairPlaceholderValues({
      name: 'x',
      price: 1290,
      priceFrom: 1290,
      priceTo: 3690,
      currency: 'SEK',
      bookingUrl: 'https://x.se/boka?r=x',
      business: { locale: 'en-GB' },
    });
    expect(english.price).toBe('1,290');
    expect(english.price_from).toBe('from SEK\u00a01,290');
    expect(english.booking_url).toBe('https://x.se/boka?r=x');
    expect(
      repairPlaceholderValues({
        name: 'x',
        priceFrom: 99.5,
        priceTo: 99.5,
        currency: 'EUR',
      }).price_from,
    ).toBe('99,50\u00a0€');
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

  it('sends the repair’s own description over the type’s, filled; a blank one counts as none', () => {
    const own = repairTexts(
      repair({ descriptionHtml: '<h2>Laga {entity_name}</h2><p>Snabbt.</p>' }),
      values,
    );
    expect(own.descriptionHtml).toBe(
      '<h2>Laga iPhone 15 &amp; Plus</h2><p>Snabbt.</p>',
    );
    expect(
      repairTexts(repair({ descriptionHtml: '  ' }), values).descriptionHtml,
    ).toBe('<p>Original skärm för <b>iPhone 15 &amp; Plus</b></p>');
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

  it('fills {attribute.<key>} with the device’s values; one it has none of is empty, never left as written', () => {
    const withAttributes = repairPlaceholderValues({
      name: 'x',
      entity: {
        name: 'iPhone 12',
        attributes: { screen_type: ['OLED'], model_number: ['A2403', 'A2172'] },
      },
      serviceTemplate: { name: 'Skärmbyte' },
    });
    const texts = repairTexts(
      repair(
        {},
        {
          seoTitleTemplate:
            '{template_name} {entity_name} ({attribute.screen_type}-skärm)',
          seoDescriptionTemplate:
            'Modell {attribute.model_number}.{attribute.color}',
          faq: [
            {
              question: 'Vilken skärm?',
              answer: '<p>{attribute.screen_type} & {attribute.color}</p>',
            },
          ],
        },
      ),
      withAttributes,
    );
    expect(texts.seoTitle).toBe('Skärmbyte iPhone 12 (OLED-skärm)');
    expect(texts.seoDescription).toBe('Modell A2403, A2172.');
    expect(texts.faq[0].answer).toBe('<p>OLED & </p>');
    // Other unknown placeholders still show, so a typo is seen
    expect(
      repairTexts(repair({}, { seoTitleTemplate: '{entity_nam}' }), values)
        .seoTitle,
    ).toBe('{entity_nam}');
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
