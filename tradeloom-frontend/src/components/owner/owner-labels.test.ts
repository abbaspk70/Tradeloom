import { describe, expect, it } from 'vitest';
import {
  chatMessagesText,
  dealFromForm,
  dealText,
  lastActiveText,
  ownPricesFromInputs,
  priceInputs,
  shopPlanText,
} from './owner-labels';

describe('shopPlanText', () => {
  it('names the plan and its state, and a shop without one', () => {
    expect(shopPlanText({ key: 'chat_pro', name: 'Chat Pro', state: 'free', deal: null })).toEqual({
      name: 'Chat Pro',
      state: 'Free',
      deal: '',
    });
    expect(shopPlanText({ key: 'chat', name: 'Chat', state: 'pending', deal: null })).toEqual({
      name: 'Chat',
      state: 'Waiting for approval',
      deal: '',
    });
    expect(shopPlanText(null)).toEqual({ name: 'No plan yet', state: '', deal: '' });
  });
});

describe('dealText', () => {
  it('lists what the deal sets', () => {
    expect(dealText({ messages: 2000, features: ['chat', 'trade_in'], note: 'Partner shop', prices: [] })).toBe(
      'Own deal: 2,000 messages · Chat, Trade-in · Partner shop',
    );
    expect(dealText({ messages: 0, features: [], note: null, prices: [] })).toBe('Own deal: 0 messages');
    expect(dealText({ messages: null, features: [], note: 'Pilot', prices: [] })).toBe('Own deal: Pilot');
    expect(
      dealText({
        messages: null,
        features: [],
        note: null,
        prices: [
          { currency: 'SEK', interval: 'month', amount: 9900 },
          { currency: 'EUR', interval: 'year', amount: 9950 },
        ],
      }),
    ).toBe('Own deal: 99 kr a month · €99.50 a year');
    expect(dealText(null)).toBe('');
  });
});

describe('dealFromForm', () => {
  const blank = { messages: '', ownFeatures: false, features: [] as ('chat' | 'catalog')[], note: '', prices: [] };
  it('is no deal when nothing is set', () => {
    expect(dealFromForm(blank)).toBeNull();
    expect(dealFromForm({ ...blank, note: '   ', features: ['chat'] })).toBeNull();
  });

  it('keeps what is set; features only when own features are on', () => {
    expect(dealFromForm({ ...blank, messages: ' 2000 ' })).toEqual({ messages: 2000, features: [], note: null, prices: [] });
    expect(dealFromForm({ ...blank, ownFeatures: true, features: ['chat'], note: ' Pilot ' })).toEqual({
      messages: null,
      features: ['chat'],
      note: 'Pilot',
      prices: [],
    });
    const prices = [{ currency: 'SEK' as const, interval: 'month' as const, amount: 9900 }];
    expect(dealFromForm({ ...blank, prices })).toEqual({ messages: null, features: [], note: null, prices });
  });
});

describe('own price fields', () => {
  it('reads the filled-in fields in minor units; blank ones are left out', () => {
    expect(ownPricesFromInputs({ 'SEK|month': ' 99 ', 'SEK|year': '', 'EUR|year': '99,50' })).toEqual([
      { currency: 'SEK', interval: 'month', amount: 9900 },
      { currency: 'EUR', interval: 'year', amount: 9950 },
    ]);
    expect(ownPricesFromInputs({})).toEqual([]);
  });

  it('is null when a field is not an amount above 0', () => {
    expect(ownPricesFromInputs({ 'SEK|month': 'cheap' })).toBeNull();
    expect(ownPricesFromInputs({ 'SEK|month': '0' })).toBeNull();
  });

  it('fills the fields from the deal', () => {
    expect(priceInputs([{ currency: 'EUR', interval: 'month', amount: 950 }])).toEqual({ 'EUR|month': '9.50' });
  });
});

describe('chatMessagesText', () => {
  it('shows the messages against the allowance', () => {
    expect(chatMessagesText(412, 5000)).toBe('412 of 5,000');
    expect(chatMessagesText(0, 1000)).toBe('0 of 1,000');
  });

  it('says when the shop has no chat, and the messages it had before losing it', () => {
    expect(chatMessagesText(0, null)).toBe('No chat');
    expect(chatMessagesText(1200, null)).toBe('1,200 (no chat now)');
  });
});

describe('lastActiveText', () => {
  const now = new Date(2026, 11, 26, 15, 0);
  it('counts whole days back', () => {
    expect(lastActiveText(new Date(2026, 11, 26, 1, 0).toISOString(), now)).toBe('Today');
    expect(lastActiveText(new Date(2026, 11, 25, 23, 0).toISOString(), now)).toBe('Yesterday');
    expect(lastActiveText(new Date(2026, 11, 20, 9, 0).toISOString(), now)).toBe('6 days ago');
    expect(lastActiveText(new Date(2026, 9, 1, 9, 0).toISOString(), now)).toBe('1 Oct 2026');
  });

  it('says Never without a sign-in', () => {
    expect(lastActiveText(null, now)).toBe('Never');
  });
});
