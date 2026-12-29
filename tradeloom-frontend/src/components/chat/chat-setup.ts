import type { BusinessProfile, ChatKnowledgeSummary, ChatSettings, ShopLocation } from '@/types';
import { businessDetailsDone, type SetupStep } from '@/components/dashboard/setup-steps';

/** What the checklist reads, each from its own screen's API */
export type ChatSetupState = {
  profile: BusinessProfile | null;
  locations: ShopLocation[];
  knowledge: ChatKnowledgeSummary;
  settings: ChatSettings;
  // Whether a visitor has written on the website (the line is pasted and works)
  hasConversation: boolean;
  // Whether the bot has answered anything yet (Try it or the website; the usage statistics)
  hasAnswered: boolean;
};

export type ChatSetupStep = SetupStep;

const count = (knowledge: ChatKnowledgeSummary, ...sources: (keyof ChatKnowledgeSummary['bySource'])[]) =>
  sources.reduce((sum, source) => sum + (knowledge.bySource[source] ?? 0), 0);

/**
 * The steps from a new chat shop to a working chat on its website (docs/design/chatbot.md,
 * step 4c), in order, each done when its data is there
 */
export function chatSetupSteps(state: ChatSetupState): ChatSetupStep[] {
  const { profile, locations, knowledge, settings } = state;
  return [
    {
      key: 'business',
      text: 'chatBusiness',
      href: '/settings',
      done: businessDetailsDone(profile),
    },
    {
      key: 'hours',
      text: 'chatHours',
      href: '/settings?tab=locations',
      done: locations.length > 0,
    },
    {
      key: 'services',
      text: 'chatServices',
      href: '/chat?tab=knowledge',
      done: count(knowledge, 'service', 'chat_service') > 0,
    },
    {
      key: 'answers',
      text: 'chatAnswers',
      href: '/chat?tab=knowledge',
      done: count(knowledge, 'faq', 'web_page') > 0,
    },
    {
      key: 'try',
      text: 'chatTry',
      href: '/chat?tab=try',
      // Answers on the website count too: a shop that went live without trying is not held back
      done: state.hasAnswered || state.hasConversation,
    },
    {
      key: 'switch-on',
      text: 'chatSwitchOn',
      href: '/chat',
      done: settings.enabled && settings.allowedOrigins.length > 0,
    },
    {
      key: 'paste',
      text: 'chatPaste',
      href: '/chat?tab=website',
      done: state.hasConversation,
    },
  ];
}
