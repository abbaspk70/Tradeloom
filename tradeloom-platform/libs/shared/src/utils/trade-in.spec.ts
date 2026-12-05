import {
  entityChain,
  resolveTradeInQuestions,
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
