import { describe, expect, it } from 'vitest';
import { chatMessagesText, lastActiveText, shopPlanText } from './owner-labels';

describe('shopPlanText', () => {
  it('names the plan and its state, and a shop without one', () => {
    expect(shopPlanText({ key: 'chat_pro', name: 'Chat Pro', state: 'free' })).toEqual({ name: 'Chat Pro', state: 'Free' });
    expect(shopPlanText({ key: 'chat', name: 'Chat', state: 'pending' })).toEqual({
      name: 'Chat',
      state: 'Waiting for approval',
    });
    expect(shopPlanText(null)).toEqual({ name: 'No plan yet', state: '' });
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
