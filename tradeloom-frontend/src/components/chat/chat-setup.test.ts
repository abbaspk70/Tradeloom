import { describe, expect, it } from 'vitest';
import type { BusinessProfile, ChatKnowledgeSummary, ChatSettings, ShopLocation } from '@/types';
import { chatSetupSteps, type ChatSetupState } from './chat-setup';

const knowledge = (bySource: Partial<ChatKnowledgeSummary['bySource']>): ChatKnowledgeSummary =>
  ({ total: 0, bySource, updatedAt: null }) as ChatKnowledgeSummary;
const empty: ChatSetupState = {
  profile: null,
  locations: [],
  knowledge: knowledge({}),
  settings: { enabled: false, allowedOrigins: [] } as unknown as ChatSettings,
  hasConversation: false,
  hasAnswered: false,
};
const done = (state: ChatSetupState) =>
  chatSetupSteps(state)
    .filter((step) => step.done)
    .map((step) => step.key);

describe('chatSetupSteps', () => {
  it('lists every step, none done for a new shop', () => {
    expect(chatSetupSteps(empty).map((step) => step.key)).toEqual(['business', 'hours', 'services', 'answers', 'try', 'switch-on', 'paste']);
    expect(done(empty)).toEqual([]);
  });

  it('marks each step from its own data', () => {
    expect(
      done({
        profile: { name: 'Fix', email: null, phone: '08-123' } as unknown as BusinessProfile,
        locations: [{ id: 'l1' } as ShopLocation],
        knowledge: knowledge({ chat_service: 2, web_page: 1 }),
        settings: { enabled: true, allowedOrigins: ['https://fix.se'] } as unknown as ChatSettings,
        hasConversation: true,
        hasAnswered: true,
      }),
    ).toEqual(['business', 'hours', 'services', 'answers', 'try', 'switch-on', 'paste']);
  });

  it('marks Try it done after the bot’s first answer, or once the website has a conversation', () => {
    expect(done({ ...empty, hasAnswered: true })).toEqual(['try']);
    expect(done({ ...empty, hasConversation: true })).toEqual(['try', 'paste']);
  });

  it('needs a way to reach the shop, a website and the chat on', () => {
    expect(
      done({
        ...empty,
        profile: { name: 'Fix', email: null, phone: null } as unknown as BusinessProfile,
        knowledge: knowledge({ service: 5 }),
        settings: { enabled: true, allowedOrigins: [] } as unknown as ChatSettings,
      }),
    ).toEqual(['services']);
  });
});
