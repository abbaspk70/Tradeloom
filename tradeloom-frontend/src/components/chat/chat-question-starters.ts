import type { ChatLanguage } from '@tradeloom/contracts';

/**
 * Questions visitors often ask a shop, offered on Chat → Knowledge so a new shop does not
 * start from a blank list (docs/design/chatbot.md § 10). Only the question: the answer is
 * the shop's. Not of one trade, as every shop sees them.
 */
const STARTERS: Record<ChatLanguage, readonly string[]> = {
  sv: [
    'Behöver jag boka tid?',
    'Hur kan jag betala?',
    'Kan jag dela upp betalningen?',
    'Vilken garanti ger ni?',
    'Hur lång tid tar det?',
    'Kan jag avboka eller ändra min tid?',
    'Vad händer om jag inte är nöjd?',
    'Finns det parkering i närheten?',
    'Tar ni emot företagskunder?',
    'Har ni presentkort?',
    'Har ni rabatt för studenter eller pensionärer?',
  ],
  en: [
    'Do I need to book?',
    'How can I pay?',
    'Can I pay in instalments?',
    'What warranty do you give?',
    'How long does it take?',
    'Can I cancel or change my booking?',
    'What if I am not happy with the result?',
    'Is there parking nearby?',
    'Do you work with business customers?',
    'Do you sell gift cards?',
    'Do you have student or senior discounts?',
  ],
};

const normalised = (question: string) =>
  question
    .trim()
    .toLowerCase()
    .replace(/[?!.\s]+$/u, '');

/** The starters in the chat's language that the shop has not written yet */
export function starterQuestions(language: ChatLanguage, existing: readonly string[]): string[] {
  const asked = new Set(existing.map(normalised));
  return STARTERS[language].filter((question) => !asked.has(normalised(question)));
}
