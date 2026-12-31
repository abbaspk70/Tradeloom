import { SaveContentGuidelinesSchema } from '@tradeloom/contracts';
import { z } from 'zod';
import { withContract } from '@/lib/form-contract';
import type { ContentGuidelines, SaveContentGuidelinesData } from '@/types';

// Settings → Content guidelines on the form pattern: the limits typed as text, checked as whole
// numbers by the contract the gateway checks

const guidelinesFields = z.object({ text: z.string(), seoTitleMax: z.string(), seoDescriptionMax: z.string() });
export type GuidelinesForm = z.infer<typeof guidelinesFields>;

export function toGuidelinesForm(guidelines: ContentGuidelines): GuidelinesForm {
  return { text: guidelines.text, seoTitleMax: String(guidelines.seoTitleMax), seoDescriptionMax: String(guidelines.seoDescriptionMax) };
}

// An empty limit is not 0: NaN fails the contract as "a number"
const whole = (value: string) => (value.trim() ? Number(value.trim()) : Number.NaN);

export function toGuidelinesRequest(form: GuidelinesForm): SaveContentGuidelinesData {
  return { text: form.text, seoTitleMax: whole(form.seoTitleMax), seoDescriptionMax: whole(form.seoDescriptionMax) };
}

export const guidelinesFormSchema = withContract(guidelinesFields, SaveContentGuidelinesSchema, toGuidelinesRequest);
