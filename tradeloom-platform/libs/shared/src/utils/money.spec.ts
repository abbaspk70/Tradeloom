import { sumMoney } from './money';

describe('sumMoney', () => {
  it('adds prices with öre exactly', () => {
    expect(0.1 + 0.2).not.toBe(0.3);
    expect(sumMoney([0.1, 0.2])).toBe(0.3);
    expect(sumMoney([1999.99, 0.01, 4849.03])).toBe(6849.03);
    expect(sumMoney(Array.from({ length: 10 }, () => 19.9))).toBe(199);
  });

  it('is 0 for nothing', () => {
    expect(sumMoney([])).toBe(0);
  });
});
