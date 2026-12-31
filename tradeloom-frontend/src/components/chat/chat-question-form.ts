import { SaveChatQuestionSchema } from '@tradeloom/contracts';
import { z } from 'zod';
import { withContract } from '@/lib/form-contract';

/** A question and its answer as the form holds them (also the request: the contract trims) */
export interface QuestionForm {
  question: string;
  answer: string;
}

/** The question form, checked by the contract the gateway uses (ui-rules.md → 5) */
export const questionFormSchema = withContract(
  z.object({ question: z.string(), answer: z.string() }) satisfies z.ZodType<QuestionForm>,
  SaveChatQuestionSchema,
  (form) => form,
);
