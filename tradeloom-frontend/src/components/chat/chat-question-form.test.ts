import { describe, expect, it } from 'vitest';
import { questionFormSchema } from './chat-question-form';

describe('questionFormSchema', () => {
  it('needs a question and an answer, each within its length', () => {
    expect(questionFormSchema.safeParse({ question: 'Behöver jag boka?', answer: 'Nej.' }).success).toBe(true);
    const result = questionFormSchema.safeParse({ question: ' ', answer: 'x'.repeat(5000) });
    expect(result.error?.issues.map((issue) => issue.path[0]).sort()).toEqual(['answer', 'question']);
  });
});
