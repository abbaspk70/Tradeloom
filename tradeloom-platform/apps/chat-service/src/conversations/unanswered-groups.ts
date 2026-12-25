import type { ChatUnansweredGroup, ChatUnansweredQuestion } from '@app/shared';
import { UNANSWERED_GROUP_EXAMPLES } from '@app/shared';
import { searchWords } from '../answers/knowledge-search';

// Two questions are one group when at least half their words are shared (Jaccard)
const SAME_QUESTION = 0.5;

const overlap = (a: Set<string>, b: Set<string>): number => {
  let shared = 0;
  for (const word of a) if (b.has(word)) shared++;
  const all = a.size + b.size - shared;
  return all === 0 ? 0 : shared / all;
};

/**
 * The questions the bot could not answer, grouped by their words ("Vad kostar skärmbyte
 * iPhone 13?" and "vad kostar skärmbyte på iphone 13" are one), so the shop sees what is
 * asked most. Takes them newest first; each group is compared by its newest question.
 * Groups asked most often come first, and among equals the most recent.
 */
export function groupUnanswered(
  questions: ChatUnansweredQuestion[],
): ChatUnansweredGroup[] {
  const groups: Array<{
    words: Set<string>;
    key: string;
    items: ChatUnansweredQuestion[];
  }> = [];
  for (const question of questions) {
    const words = new Set(searchWords(question.text));
    const key = question.text.trim().toLowerCase();
    const group = groups.find((candidate) =>
      words.size === 0
        ? candidate.key === key
        : overlap(words, candidate.words) >= SAME_QUESTION,
    );
    if (group) group.items.push(question);
    else groups.push({ words, key, items: [question] });
  }
  // Array.prototype.sort is stable: equal counts keep newest first
  return groups
    .sort((a, b) => b.items.length - a.items.length)
    .map(({ items }) => ({
      count: items.length,
      lastAskedAt: items[0].askedAt,
      questions: items.slice(0, UNANSWERED_GROUP_EXAMPLES),
    }));
}
