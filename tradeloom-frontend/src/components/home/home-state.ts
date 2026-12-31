import type { SetupStep } from '@/components/dashboard/setup-steps';

// The dashboard home follows the shop's state by one rule (docs/design/dashboard-redesign.md →
// Foundations 6), decided here and never in the page's markup. Pure, tested.

export type HomeState =
  /** The chat is not on the website yet: the setup path, the current step open */
  | { kind: 'setting-up'; current: SetupStep; done: number; total: number }
  /** The customers waiting first, the questions the bot could not answer, the month and the steps still open */
  | { kind: 'running'; openSteps: SetupStep[] }
  /** The plan ended (the chat takes contact forms only): the customers waiting, the billing banner above */
  | { kind: 'contact-only' }
  /** A plan without the chat: the shop's own setup and its screens */
  | { kind: 'no-chat' };

export interface HomeInput {
  hasChat: boolean;
  /** The chat's checklist (admins only; null for Staff, or while it loads) */
  chatSteps: SetupStep[] | null;
  /** The shop's plan has ended (the billing state, admins only) */
  planEnded: boolean;
}

/** The last step is pasting the line: until a visitor has written on the website, the shop is setting up */
const CHAT_LIVE_STEP = 'paste';

export function homeState({ hasChat, chatSteps, planEnded }: HomeInput): HomeState {
  if (!hasChat) return { kind: 'no-chat' };
  if (planEnded) return { kind: 'contact-only' };
  if (!chatSteps) return { kind: 'running', openSteps: [] };
  const live = chatSteps.find((step) => step.key === CHAT_LIVE_STEP)?.done ?? true;
  const open = chatSteps.filter((step) => !step.done);
  if (!live && open.length > 0) {
    return { kind: 'setting-up', current: open[0], done: chatSteps.length - open.length, total: chatSteps.length };
  }
  return { kind: 'running', openSteps: open };
}
