import { placeholdersIn } from './placeholders';

/**
 * Which shared FAQ entries the chat bot answers from (docs/design/chatbot.md § 10): a
 * service type's FAQ and the trade-in pages' FAQ are shown on many pages, each filled with
 * that page's values. The bot keeps one copy of an entry, so an entry is used only when
 * its placeholders say the same on every page: the type's name and the item in general
 * words. An entry with a value of one record ({price}, {duration}, {max_price}, an
 * attribute) is left out; that record's own facts have the value.
 */
export const CHAT_FAQ_GENERAL_PLACEHOLDERS = {
  service_type: ['template_name', 'entity_name'],
  trade_in: ['entity_name'],
} as const satisfies Record<string, readonly string[]>;
export type ChatFaqKind = keyof typeof CHAT_FAQ_GENERAL_PLACEHOLDERS;

/** The placeholders that keep an entry out of the chat; none when the bot uses it */
export function chatFaqLeftOutBy(
  kind: ChatFaqKind,
  question: string,
  answer: string,
): string[] {
  const general: readonly string[] = CHAT_FAQ_GENERAL_PLACEHOLDERS[kind];
  return placeholdersIn(`${question} ${answer}`).filter(
    (name) => !general.includes(name),
  );
}
