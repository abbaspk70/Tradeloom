import { describe, expect, it } from 'vitest';
import { chatMessagesText, dealFromForm, dealText, lastActiveText, shopPlanText } from './owner-labels';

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
    expect(dealText({ messages: 2000, features: ['chat', 'trade_in'], note: 'Partner shop' })).toBe(
      'Own deal: 2,000 messages · Chat, Trade-in · Partner shop',
    );
    expect(dealText({ messages: 0, features: [], note: null })).toBe('Own deal: 0 messages');
    expect(dealText({ messages: null, features: [], note: 'Pilot' })).toBe('Own deal: Pilot');
    expect(dealText(null)).toBe('');
  });
});

describe('dealFromForm', () => {
  const blank = { messages: '', ownFeatures: false, features: [] as ('chat' | 'catalog')[], note: '' };
  it('is no deal when nothing is set', () => {
    expect(dealFromForm(blank)).toBeNull();
    expect(dealFromForm({ ...blank, note: '   ', features: ['chat'] })).toBeNull();
  });

  it('keeps what is set; features only when own features are on', () => {
    expect(dealFromForm({ ...blank, messages: ' 2000 ' })).toEqual({ messages: 2000, features: [], note: null });
    expect(dealFromForm({ ...blank, ownFeatures: true, features: ['chat'], note: ' Pilot ' })).toEqual({
      messages: null,
      features: ['chat'],
      note: 'Pilot',
    });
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
