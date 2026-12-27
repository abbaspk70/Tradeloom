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
      label: 'Add your business details',
      hint: 'Your name and how customers reach you: the bot gives them.',
      href: '/settings',
      done: businessDetailsDone(profile),
    },
    {
      key: 'hours',
      label: 'Add your address and opening hours',
      hint: 'A location with its opening hours.',
      href: '/settings?tab=locations',
      done: locations.length > 0,
    },
    {
      key: 'services',
      label: 'Add your services and prices',
      hint: 'What you offer and what it costs.',
      href: '/chat?tab=knowledge',
      done: count(knowledge, 'service', 'chat_service') > 0,
    },
    {
      key: 'answers',
      label: 'Add questions and answers or your web pages',
      hint: 'How you work: booking, payment, delivery, returns.',
      href: '/chat?tab=knowledge',
      done: count(knowledge, 'faq', 'web_page') > 0,
    },
    {
      key: 'try',
      label: 'Ask your bot a few questions',
      hint: 'Try it answers exactly as your website will: check the prices and opening hours it gives.',
      href: '/chat?tab=try',
      // Answers on the website count too: a shop that went live without trying is not held back
      done: state.hasAnswered || state.hasConversation,
    },
    {
      key: 'switch-on',
      label: 'Add your website and switch the chat on',
      hint: 'Chat settings: Allowed websites, then Chat on.',
      href: '/chat',
      done: settings.enabled && settings.allowedOrigins.length > 0,
    },
    {
      key: 'paste',
      label: 'Put the chat on your website',
      hint: 'Paste one line into your website; done when the first visitor writes.',
      href: '/chat?tab=website',
      done: state.hasConversation,
    },
  ];
}
