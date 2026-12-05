import { describe, expect, it } from 'vitest';
import { formToPayload, questionToForm, readPercent } from './question-form';
import type { TradeInQuestion } from '@/types';

const apple = { id: 'apple', name: 'Apple', slug: 'apple' };
const iphone15 = { id: 'iphone-15', name: 'iPhone 15', slug: 'iphone-15' };

const question: TradeInQuestion = {
  id: 'q1',
  key: 'screen',
  label: 'Skärm',
  multiple: false,
  appliesToAll: true,
  position: 0,
  entities: [],
  answers: [
    {
      id: 'a1',
      key: 'sprucken',
      label: 'Sprucken',
      deductionPercent: 35,
      appliesToAll: false,
      entities: [apple],
      deductions: [{ entity: iphone15, deductionPercent: 40 }],
    },
  ],
};

describe('trade-in question form', () => {
  it('turns a saved question into the form and back into the same request', () => {
    expect(formToPayload(questionToForm(question))).toEqual({
      label: 'Skärm',
      multiple: false,
      appliesToAll: true,
      entityIds: [],
      answers: [
        {
          id: 'a1',
          label: 'Sprucken',
          deductionPercent: 35,
          appliesToAll: false,
          entityIds: ['apple'],
          deductions: [{ entityId: 'iphone-15', deductionPercent: 40 }],
        },
      ],
    });
  });

  it('sends no entities for "all entities", and no id for a new answer', () => {
    const form = questionToForm(question);
    form.answers[0].appliesToAll = true;
    form.answers.push({ label: 'Som ny', percent: '0', appliesToAll: true, entities: [apple], deductions: [] });
    const payload = formToPayload(form);
    expect(payload.answers[0].entityIds).toEqual([]);
    expect(payload.answers[1]).not.toHaveProperty('id');
    expect(payload.answers[1].entityIds).toEqual([]);
  });

  it('reads percentages with a comma and refuses one out of range, naming where', () => {
    expect(readPercent('12,5', 'x')).toBe(12.5);
    const form = questionToForm(question);
    form.answers[0].deductions[0].percent = '140';
    expect(() => formToPayload(form)).toThrow('Sprucken on iPhone 15: "140" is not a percentage from 0 to 100');
    form.answers[0].deductions[0].percent = '';
    expect(() => formToPayload(form)).toThrow('is not a percentage');
  });
});
