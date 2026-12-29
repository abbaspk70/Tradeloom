import type { TradeInEntityRef, TradeInQuestion, UpdateTradeInQuestionData } from '@/types';

// A trade-in question as its form edits it: percentages as typed text, entities with
// their names so the chips can show them.

export interface DeductionForm {
  entity: TradeInEntityRef;
  percent: string;
}

export interface AnswerForm {
  id?: string;
  label: string;
  percent: string;
  appliesToAll: boolean;
  entities: TradeInEntityRef[];
  deductions: DeductionForm[];
}

export interface QuestionForm {
  key: string;
  label: string;
  multiple: boolean;
  appliesToAll: boolean;
  entities: TradeInEntityRef[];
  answers: AnswerForm[];
}

export const emptyAnswer = (): AnswerForm => ({
  label: '',
  percent: '0',
  appliesToAll: true,
  entities: [],
  deductions: [],
});

export const emptyQuestion = (): QuestionForm => ({
  key: '',
  label: '',
  multiple: false,
  appliesToAll: true,
  entities: [],
  answers: [emptyAnswer()],
});

export function questionToForm(question: TradeInQuestion): QuestionForm {
  return {
    key: question.key,
    label: question.label,
    multiple: question.multiple,
    appliesToAll: question.appliesToAll,
    entities: question.entities,
    answers: question.answers.map((answer) => ({
      id: answer.id,
      label: answer.label,
      percent: String(answer.deductionPercent),
      appliesToAll: answer.appliesToAll,
      entities: answer.entities,
      deductions: answer.deductions.map((d) => ({ entity: d.entity, percent: String(d.deductionPercent) })),
    })),
  };
}

/** A percentage the form cannot read: the answer (empty: unnamed), the entity it is for, and the text */
export class PercentError extends Error {
  constructor(
    readonly answer: string,
    readonly entity: string | null,
    readonly value: string,
  ) {
    super(`${answer || 'An answer'}${entity ? ` on ${entity}` : ''}: "${value}" is not a percentage from 0 to 100`);
  }
}

/** A percentage typed as "35", "12,5" or "12.5"; throws a PercentError naming where it is. */
export function readPercent(text: string, answer: string, entity: string | null = null): number {
  const value = Number(text.trim().replace(',', '.'));
  if (!text.trim() || !Number.isFinite(value) || value < 0 || value > 100) {
    throw new PercentError(answer, entity, text);
  }
  return value;
}

/** The request body (without the key, fixed after creation). Throws on a bad percentage. */
export function formToPayload(form: QuestionForm): UpdateTradeInQuestionData {
  return {
    label: form.label.trim(),
    multiple: form.multiple,
    appliesToAll: form.appliesToAll,
    entityIds: form.appliesToAll ? [] : form.entities.map((e) => e.id),
    answers: form.answers.map((answer) => {
      const name = answer.label.trim();
      return {
        ...(answer.id && { id: answer.id }),
        label: answer.label.trim(),
        deductionPercent: readPercent(answer.percent, name),
        appliesToAll: answer.appliesToAll,
        entityIds: answer.appliesToAll ? [] : answer.entities.map((e) => e.id),
        deductions: answer.deductions.map((d) => ({
          entityId: d.entity.id,
          deductionPercent: readPercent(d.percent, name, d.entity.name),
        })),
      };
    }),
  };
}

/** "Everywhere" or the entities' names, for the list; `words` in the reader's language */
export const whereLabel = (
  appliesToAll: boolean,
  entities: TradeInEntityRef[],
  words: { all: string; none: string },
) => (appliesToAll ? words.all : entities.length ? entities.map((e) => e.name).join(', ') : words.none);
