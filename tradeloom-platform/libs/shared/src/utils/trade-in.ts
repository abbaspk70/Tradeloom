import type { TradeInDevice } from '@tradeloom/contracts';

/** A trade-in answer as stored, with where it applies and its per-entity percentages. */
export interface TradeInAnswerSource {
  key: string;
  label: string;
  deductionPercent: number;
  appliesToAll: boolean;
  entityIds: string[];
  deductions: { entityId: string; deductionPercent: number }[];
}

/** A trade-in question as stored, its answers in display order. */
export interface TradeInQuestionSource {
  key: string;
  label: string;
  multiple: boolean;
  appliesToAll: boolean;
  entityIds: string[];
  answers: TradeInAnswerSource[];
}

/**
 * An entity and its ancestors, nearest first (the device, its series, its brand).
 * Stops at a missing parent and at a repeated id, so a parent cycle cannot loop.
 */
export function entityChain(
  entityId: string,
  parentOf: (id: string) => string | null | undefined,
): string[] {
  const chain: string[] = [];
  let current: string | null | undefined = entityId;
  while (current && !chain.includes(current)) {
    chain.push(current);
    current = parentOf(current);
  }
  return chain;
}

const appliesTo = (
  item: { appliesToAll: boolean; entityIds: string[] },
  chain: string[],
) => item.appliesToAll || item.entityIds.some((id) => chain.includes(id));

/**
 * The questions asked for one device, each with the answers offered for it and the
 * percentage that applies: the one set on the nearest entity in its chain, else the
 * answer's own. A question left without answers is not asked.
 */
export function resolveTradeInQuestions(
  questions: TradeInQuestionSource[],
  chain: string[],
): TradeInDevice['questions'] {
  return questions
    .filter((question) => appliesTo(question, chain))
    .map((question) => ({
      key: question.key,
      label: question.label,
      multiple: question.multiple,
      answers: question.answers
        .filter((answer) => appliesTo(answer, chain))
        .map((answer) => {
          const nearest = chain
            .map((id) => answer.deductions.find((d) => d.entityId === id))
            .find((deduction) => deduction !== undefined);
          return {
            key: answer.key,
            label: answer.label,
            percent: nearest?.deductionPercent ?? answer.deductionPercent,
          };
        }),
    }))
    .filter((question) => question.answers.length > 0);
}
