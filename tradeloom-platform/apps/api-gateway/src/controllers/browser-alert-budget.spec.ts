import { BrowserAlertBudget } from './browser-alert-budget';

describe('BrowserAlertBudget', () => {
  it('allows the budget in an hour, then nothing until the next hour', () => {
    const budget = new BrowserAlertBudget(2);
    const at = new Date('2026-12-31T10:05:00Z');
    expect(budget.take(at)).toBe(true);
    expect(budget.take(at)).toBe(true);
    expect(budget.take(new Date('2026-12-31T10:59:00Z'))).toBe(false);
    expect(budget.take(new Date('2026-12-31T11:00:00Z'))).toBe(true);
  });
});
