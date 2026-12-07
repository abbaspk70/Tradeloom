import {
  entityChain,
  resolveTradeInQuestions,
  tradeInPageTexts,
  tradeInPlaceholderValues,
  type TradeInAnswerSource,
  type TradeInQuestionSource,
} from './trade-in';

// apple → iphone-15-series → iphone-15; samsung → galaxy-s24
const parents: Record<string, string | null> = {
  apple: null,
  'iphone-15-series': 'apple',
  'iphone-15': 'iphone-15-series',
  samsung: null,
  'galaxy-s24': 'samsung',
};
const chainOf = (id: string) => entityChain(id, (e) => parents[e]);

const answer = (
  key: string,
  deductionPercent: number,
  more: Partial<TradeInAnswerSource> = {},
): TradeInAnswerSource => ({
  key,
  label: key,
  deductionPercent,
  appliesToAll: true,
  entityIds: [],
  deductions: [],
  ...more,
});

const question = (
  key: string,
  answers: TradeInAnswerSource[],
  more: Partial<TradeInQuestionSource> = {},
): TradeInQuestionSource => ({
  key,
  label: key,
  multiple: false,
  appliesToAll: true,
  entityIds: [],
  answers,
  ...more,
});

describe('entityChain', () => {
  it('lists the entity and its ancestors, nearest first', () => {
    expect(chainOf('iphone-15')).toEqual([
      'iphone-15',
      'iphone-15-series',
      'apple',
    ]);
  });

  it('stops at a parent cycle', () => {
    const cyclic: Record<string, string> = { a: 'b', b: 'a' };
    expect(entityChain('a', (id) => cyclic[id])).toEqual(['a', 'b']);
  });
});

describe('resolveTradeInQuestions', () => {
  const screen = question('screen', [
    answer('perfect', 0),
    answer('cracked', 35, {
      deductions: [
        { entityId: 'apple', deductionPercent: 30 },
        { entityId: 'iphone-15', deductionPercent: 40 },
      ],
    }),
  ]);
  const battery = question('battery', [answer('below_80', 15)], {
    appliesToAll: false,
    entityIds: ['apple'],
  });
  const faults = question(
    'faults',
    [
      answer('face_id', 20, { appliesToAll: false, entityIds: ['apple'] }),
      answer('s_pen', 10, { appliesToAll: false, entityIds: ['samsung'] }),
      answer('camera', 25),
    ],
    { multiple: true },
  );

  it('takes the percentage of the nearest entity, else the answer default', () => {
    const [onIphone15] = resolveTradeInQuestions(
      [screen],
      chainOf('iphone-15'),
    );
    expect(onIphone15.answers).toEqual([
      { key: 'perfect', label: 'perfect', percent: 0 },
      { key: 'cracked', label: 'cracked', percent: 40 },
    ]);
    const [onSeries] = resolveTradeInQuestions(
      [screen],
      chainOf('iphone-15-series'),
    );
    expect(onSeries.answers[1].percent).toBe(30);
    const [onGalaxy] = resolveTradeInQuestions([screen], chainOf('galaxy-s24'));
    expect(onGalaxy.answers[1].percent).toBe(35);
  });

  it('asks a limited question only under its entities', () => {
    const keys = (id: string) =>
      resolveTradeInQuestions([screen, battery], chainOf(id)).map((q) => q.key);
    expect(keys('iphone-15')).toEqual(['screen', 'battery']);
    expect(keys('galaxy-s24')).toEqual(['screen']);
  });

  it('offers limited answers only under their entities, keeping the order', () => {
    const answers = (id: string) =>
      resolveTradeInQuestions([faults], chainOf(id))[0].answers.map(
        (a) => a.key,
      );
    expect(answers('iphone-15')).toEqual(['face_id', 'camera']);
    expect(answers('galaxy-s24')).toEqual(['s_pen', 'camera']);
    expect(
      resolveTradeInQuestions([faults], chainOf('apple'))[0].multiple,
    ).toBe(true);
  });

  it('drops a question none of whose answers apply', () => {
    const onlyApple = question('apple_only', [
      answer('x', 5, { appliesToAll: false, entityIds: ['apple'] }),
    ]);
    expect(resolveTradeInQuestions([onlyApple], chainOf('galaxy-s24'))).toEqual(
      [],
    );
  });
});

describe('trade-in page texts', () => {
  const values = tradeInPlaceholderValues({
    chainNames: ['iPhone 13 & mini', 'iPhone', 'Apple'],
    maxPrice: 2500,
    locale: 'sv-SE',
    currency: 'SEK',
  });
  const templates = {
    descriptionTemplate: '<p>Sälj din {entity_name} från {top_entity_name}</p>',
    seoTitleTemplate: 'Sälj din {entity_name} – upp till {max_price}',
    seoDescriptionTemplate: 'Få ett pris för din {parent_name}.',
    faq: [
      {
        question: 'Vad får jag för {entity_name}?',
        answer: 'Upp till <b>{max_price}</b>.',
      },
    ],
  };

  it('fills the placeholders: names nearest first, the price in the shop’s currency', () => {
    expect(values).toMatchObject({
      entity_name: 'iPhone 13 & mini',
      parent_name: 'iPhone',
      top_entity_name: 'Apple',
    });
    // sv-SE groups and spaces with non-breaking spaces
    expect(values.max_price).toMatch(/^2\s500\skr$/);
  });

  it('uses the templates, escaping values in HTML only', () => {
    const page = tradeInPageTexts({ templates, own: null }, values);
    expect(page.description).toBe(
      '<p>Sälj din iPhone 13 &amp; mini från Apple</p>',
    );
    expect(page.seoTitle).toMatch(
      /^Sälj din iPhone 13 & mini – upp till 2\s500\skr$/,
    );
    expect(page.seoDescription).toBe('Få ett pris för din iPhone.');
    expect(page.faq).toHaveLength(1);
    expect(page.faq[0].question).toBe('Vad får jag för iPhone 13 & mini?');
    expect(page.faq[0].answer).toMatch(/^Upp till <b>2\s500\skr<\/b>\.$/);
  });

  it('prefers the device’s own texts; blank ones and an empty editor fall back', () => {
    const page = tradeInPageTexts(
      {
        templates,
        own: {
          description: '<p><br></p>',
          seoTitle: 'Egen titel {entity_name}',
          seoDescription: '  ',
        },
      },
      values,
    );
    expect(page.description).toBe(
      '<p>Sälj din iPhone 13 &amp; mini från Apple</p>',
    );
    expect(page.seoTitle).toBe('Egen titel iPhone 13 & mini');
    expect(page.seoDescription).toBe('Få ett pris för din iPhone.');
  });

  it('sends nothing without templates or own texts', () => {
    expect(tradeInPageTexts({ templates: null, own: null }, values)).toEqual({
      description: null,
      seoTitle: null,
      seoDescription: null,
      faq: [],
    });
  });

  it('keeps an unknown placeholder as written, so a typo shows', () => {
    const page = tradeInPageTexts(
      {
        templates: { ...templates, seoTitleTemplate: 'Sälj {entity_nam}' },
        own: null,
      },
      values,
    );
    expect(page.seoTitle).toBe('Sälj {entity_nam}');
  });
});
