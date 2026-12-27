import { SaveChatSimpleServiceSchema } from './chat.contracts';

const valid = (body: object) =>
  SaveChatSimpleServiceSchema.safeParse({ name: 'Skärmbyte', ...body }).success;

describe('SaveChatSimpleServiceSchema: category and price range', () => {
  it('takes a category and a range above the price', () => {
    expect(valid({ category: 'Skärm', price: 500, priceTo: 900 })).toBe(true);
    expect(valid({ category: null, price: 500, priceTo: null })).toBe(true);
  });

  it('refuses a range without a price, not above it, or with "from"', () => {
    expect(valid({ priceTo: 900 })).toBe(false);
    expect(valid({ price: 900, priceTo: 900 })).toBe(false);
    expect(valid({ price: 900, priceTo: 500 })).toBe(false);
    expect(valid({ price: 500, priceTo: 900, priceIsFrom: true })).toBe(false);
  });

  it('refuses a category over 60 characters', () => {
    expect(valid({ category: 'x'.repeat(61) })).toBe(false);
  });
});
