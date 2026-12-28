import {
  CreateTradeInQuestionSchema,
  SaveTradeInPricesSchema,
  tradeInOffer,
} from './trade-in.contracts';

describe('tradeInOffer', () => {
  it('takes each percentage off the base price and rounds down to the step', () => {
    // 5000 − 35 % − 10 % = 2750
    expect(tradeInOffer(5000, [35, 10], 10)).toBe(2750);
    // 4999 − 3 % = 4849.03 → 4840
    expect(tradeInOffer(4999, [3], 10)).toBe(4840);
    expect(tradeInOffer(4999, [3], 1)).toBe(4849);
    expect(tradeInOffer(4999, [3], 50)).toBe(4800);
  });

  it('gives the base price with no answers and 0 at 100 % or more', () => {
    expect(tradeInOffer(4800, [], 10)).toBe(4800);
    expect(tradeInOffer(4800, [100], 10)).toBe(0);
    expect(tradeInOffer(4800, [60, 70], 10)).toBe(0);
  });

  it('is not pushed a step down by float error', () => {
    // 0.1 + 0.2 style error: 1000 × 0.7 = 699.9999…
    expect(tradeInOffer(1000, [30], 10)).toBe(700);
    expect(tradeInOffer(1000, [7], 10)).toBe(930);
    expect(tradeInOffer(4800, [33.33], 1)).toBe(3200);
  });

  it('counts percentages and prices with two decimals exactly', () => {
    // 1999 − 7.5 % = 1849.075 → 1849
    expect(tradeInOffer(1999, [7.5], 1)).toBe(1849);
    // 1999.90 − 10 % = 1799.91 with a 0.5 kr step → 1799.5
    expect(tradeInOffer(1999.9, [10], 0.5)).toBe(1799.5);
    // 0.1 + 0.2 % off 10 000 = 9970 exactly
    expect(tradeInOffer(10_000, [0.1, 0.2], 1)).toBe(9970);
    expect(tradeInOffer(4800, [99.99], 1)).toBe(0);
    expect(tradeInOffer(4800, [99.99], 0.01)).toBe(0.48);
  });
});

describe('trade-in request schemas', () => {
  const answer = {
    label: 'Sprucken',
    deductionPercent: 35,
    appliesToAll: true,
    entityIds: [],
    deductions: [],
  };

  it('takes a question with its answers and refuses one without', () => {
    const question = {
      key: 'screen',
      label: 'Skärmens skick',
      multiple: false,
      appliesToAll: true,
      entityIds: [],
    };
    expect(
      CreateTradeInQuestionSchema.safeParse({ ...question, answers: [answer] })
        .success,
    ).toBe(true);
    expect(
      CreateTradeInQuestionSchema.safeParse({ ...question, answers: [] })
        .success,
    ).toBe(false);
    expect(
      CreateTradeInQuestionSchema.safeParse({
        ...question,
        answers: [{ ...answer, deductionPercent: 120 }],
      }).success,
    ).toBe(false);
  });

  it('takes prices per storage value or one price without', () => {
    expect(
      SaveTradeInPricesSchema.safeParse({
        prices: [{ attributeValueId: null, price: 1200 }],
      }).success,
    ).toBe(true);
    expect(
      SaveTradeInPricesSchema.safeParse({
        prices: [{ attributeValueId: null, price: -1 }],
      }).success,
    ).toBe(false);
  });
});
