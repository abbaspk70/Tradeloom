import { describe, expect, it } from 'vitest';
import type { OfferedPlan } from '@tradeloom/contracts';
import { kronor, monthsFree, sekPrice, websitePlans } from './plans';

const plan = (key: string, features: OfferedPlan['features'], month: number, year: number): OfferedPlan => ({
  key,
  name: key,
  features,
  monthlyMessages: 1000,
  chatServices: 200,
  prices: [
    { currency: 'SEK', interval: 'month', amount: month },
    { currency: 'SEK', interval: 'year', amount: year },
    { currency: 'EUR', interval: 'month', amount: 4500 },
  ],
});

describe('website plans', () => {
  const chat = plan('chat', ['chat'], 49500, 495000);
  const pro = plan('chat_pro', ['chat', 'catalog'], 99500, 995000);
  const full = plan('tradeloom', ['chat', 'catalog', 'store_sync', 'trade_in'], 199500, 1995000);

  it('sells the plans without the store connection', () => {
    expect(websitePlans([chat, pro, full]).map((p) => p.key)).toEqual(['chat', 'chat_pro']);
  });

  it('reads the price in kronor and writes it the Swedish way', () => {
    expect(sekPrice(chat, 'month')).toBe(49500);
    expect(kronor(49500)).toBe('495 kr');
    // A narrow no-break space groups thousands in Swedish
    expect(kronor(495000).replace(/\s/g, ' ')).toBe('4 950 kr');
  });

  it('says how many months the year saves only when it is a whole number', () => {
    expect(monthsFree(chat)).toBe(2);
    expect(monthsFree(plan('x', ['chat'], 49500, 500000))).toBeNull();
    expect(monthsFree(plan('x', ['chat'], 49500, 594000))).toBeNull();
  });
});
