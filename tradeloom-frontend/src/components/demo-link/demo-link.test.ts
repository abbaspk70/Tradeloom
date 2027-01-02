import { describe, expect, it } from 'vitest';
import type { OfferedPlan } from '@/types';
import { interestFormSchema, lowestMonthly, secretFromHash, toInterestRequest } from './demo-link';

const SECRET = 'a'.repeat(43);

describe('the demo link page', () => {
  it('reads the secret from the address’s fragment, nothing else', () => {
    expect(secretFromHash(`#${SECRET}`)).toBe(SECRET);
    expect(secretFromHash('')).toBeNull();
    expect(secretFromHash('#short')).toBeNull();
    expect(secretFromHash(`#${SECRET}&x=1`)).toBeNull();
  });

  it('finds the cheapest monthly price in the currency', () => {
    const plan = (name: string, amount: number, interval: 'month' | 'year' = 'month'): OfferedPlan => ({
      key: name.toLowerCase(),
      name,
      features: ['chat'],
      monthlyMessages: 1000, chatServices: 200,
      prices: [{ currency: 'SEK', interval, amount }],
    });
    expect(lowestMonthly([plan('Chat Pro', 99500), plan('Chat', 49500), plan('Yearly', 100, 'year')], 'SEK')).toEqual({ plan: 'Chat', amount: 49500 });
    expect(lowestMonthly([plan('Chat', 49500)], 'EUR')).toBeNull();
  });

  it('sends I want this with the secret, empty fields as none', () => {
    const form = { name: ' Anna ', email: 'anna@example.test', phone: '', message: '' };
    expect(toInterestRequest(SECRET, form)).toEqual({ secret: SECRET, name: 'Anna', email: 'anna@example.test', phone: null, message: null });
    expect(interestFormSchema(SECRET).safeParse(form).success).toBe(true);
    expect(interestFormSchema(SECRET).safeParse({ ...form, email: 'no' }).success).toBe(false);
  });
});
