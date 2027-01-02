import { describe, expect, it } from 'vitest';
import type { OwnerPlan } from '@/types';
import { changesShops, movedKeys, planFormFrom, planRequests } from './plan-form';

const chat: OwnerPlan = {
  key: 'chat',
  name: 'Chat',
  features: ['chat'],
  monthlyMessages: 1000,
  chatServices: 200,
  offered: true,
  position: 2,
  prices: [
    { currency: 'SEK', interval: 'month', amount: 49500 },
    { currency: 'EUR', interval: 'month', amount: 4550 },
  ],
  shops: 3,
};

describe('planFormFrom', () => {
  it('shows the prices as amounts, empty where the plan has none', () => {
    const form = planFormFrom(chat);
    expect(form.prices).toEqual({ 'SEK|month': '495', 'SEK|year': '', 'EUR|month': '45.50', 'EUR|year': '' });
    expect(form.monthlyMessages).toBe('1000');
  });
  it('starts a new plan with the chat, not offered', () => {
    expect(planFormFrom(null)).toMatchObject({ key: '', features: ['chat'], offered: false });
  });
});

describe('planRequests', () => {
  it('turns the form into the plan and the prices it has', () => {
    const form = { ...planFormFrom(chat), prices: { ...planFormFrom(chat).prices, 'SEK|year': '4 950' } };
    expect(planRequests(form, chat)).toEqual({
      ok: true,
      plan: { name: 'Chat', features: ['chat'], monthlyMessages: 1000, chatServices: 200, offered: true },
      prices: [
        { currency: 'SEK', interval: 'month', amount: 49500 },
        { currency: 'SEK', interval: 'year', amount: 495000 },
        { currency: 'EUR', interval: 'month', amount: 4550 },
      ],
    });
  });
  it('refuses an emptied price, a wrong amount, a missing name and no price at all', () => {
    const form = planFormFrom(chat);
    expect(planRequests({ ...form, prices: { ...form.prices, 'SEK|month': '' } }, chat)).toMatchObject({ ok: false });
    expect(planRequests({ ...form, prices: { ...form.prices, 'EUR|year': '12,345' } }, chat)).toMatchObject({
      ok: false,
    });
    expect(planRequests({ ...form, name: ' ' }, chat)).toMatchObject({ ok: false });
    expect(planRequests({ ...form, monthlyMessages: '1.5' }, chat)).toMatchObject({ ok: false });
    expect(planRequests({ ...form, chatServices: '5001' }, chat)).toMatchObject({ ok: false });
    expect(planRequests({ ...form, chatServices: '2000' }, chat)).toMatchObject({ ok: true, plan: { chatServices: 2000 } });
    expect(planRequests(planFormFrom(null), null)).toEqual({ ok: false, error: 'Give the plan a name' });
    expect(planRequests({ ...planFormFrom(null), name: 'New' }, null)).toEqual({
      ok: false,
      error: 'Give the plan at least one price',
    });
  });
});

describe('changesShops', () => {
  const plan = { name: 'Other name', features: ['chat' as const], monthlyMessages: 1000, chatServices: 200, offered: false };
  it('is true only when features or messages change', () => {
    expect(changesShops(chat, plan)).toBe(false);
    expect(changesShops(chat, { ...plan, monthlyMessages: 1500 })).toBe(true);
    expect(changesShops(chat, { ...plan, chatServices: 2000 })).toBe(true);
    expect(changesShops(chat, { ...plan, features: ['chat', 'catalog'] })).toBe(true);
  });
});

describe('movedKeys', () => {
  it('swaps with the neighbour and stays put at the ends', () => {
    expect(movedKeys(['a', 'b', 'c'], 1, -1)).toEqual(['b', 'a', 'c']);
    expect(movedKeys(['a', 'b', 'c'], 1, 1)).toEqual(['a', 'c', 'b']);
    expect(movedKeys(['a', 'b'], 0, -1)).toEqual(['a', 'b']);
  });
});
