import { chatFaqLeftOutBy, type ChatFaqKind, type FaqItem } from '@tradeloom/contracts';

/** One shared FAQ entry as the Chat screen lists it: where it is, and whether the bot uses it */
export interface SharedFaqRow {
  question: string;
  answer: string;
  // The service types that show it (one name for a trade-in entry: none)
  on: string[];
  // The placeholders that keep it out of the chat; empty when the bot uses it
  leftOutBy: string[];
}

const filled = (item: FaqItem) => item.question.trim() !== '' && item.answer.trim() !== '';

const row = (kind: ChatFaqKind, item: FaqItem, on: string[]): SharedFaqRow => ({
  question: item.question,
  answer: item.answer,
  on,
  leftOutBy: chatFaqLeftOutBy(kind, item.question, item.answer),
});

/**
 * The active service types' FAQ entries, an entry several types share once naming them
 * (as the bot's copy holds them, chat-service facts.ts serviceTypeFaqFacts)
 */
export function serviceTypeFaqRows(types: readonly { name: string; isActive: boolean; faq: FaqItem[] }[]): SharedFaqRow[] {
  const byText = new Map<string, SharedFaqRow>();
  for (const type of types) {
    if (!type.isActive) continue;
    for (const item of type.faq.filter(filled)) {
      const key = `${item.question}\n${item.answer}`;
      const existing = byText.get(key);
      if (!existing) byText.set(key, row('service_type', item, [type.name]));
      else if (!existing.on.includes(type.name)) existing.on.push(type.name);
    }
  }
  return [...byText.values()];
}

/** The trade-in pages' shared FAQ entries, an entry saved twice once */
export function tradeInFaqRows(faq: readonly FaqItem[]): SharedFaqRow[] {
  const byText = new Map<string, SharedFaqRow>();
  for (const item of faq.filter(filled)) {
    const key = `${item.question}\n${item.answer}`;
    if (!byText.has(key)) byText.set(key, row('trade_in', item, []));
  }
  return [...byText.values()];
}

/** "{price} and {duration}": the placeholders as the shop writes them */
export function placeholderList(names: readonly string[]): string {
  const written = names.map((name) => `{${name}}`);
  return written.length <= 1 ? (written[0] ?? '') : `${written.slice(0, -1).join(', ')} and ${written[written.length - 1]}`;
}
