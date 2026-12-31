import type { z } from 'zod';
import { contractText } from './api/error-text';

// A settings form whose fields are a contract's (ui-rules.md → 5): the form schema holds what
// the fields show, and the request built from it (toRequest) is checked by the very contract the
// gateway checks, so the rules live in one place. Each of the contract's issues goes to the
// field it is about, in the reader's language (contractText; Zod's own texts follow z.config).

/**
 * The form schema with the contract's check added: `toRequest` builds the request, `fieldOf`
 * names the form field for the request's top-level key (the same name when left out).
 */
export function withContract<Form extends z.ZodObject, Request>(
  formSchema: Form,
  contract: z.ZodType<unknown, Request>,
  toRequest: (form: z.infer<Form>) => Request,
  fieldOf: (requestKey: string) => string = (key) => key,
) {
  return formSchema.superRefine((form, ctx) => addContractIssues(contract, toRequest(form), ctx, fieldOf));
}

/** The contract's issues on a request, each on its form field: for a form whose own check comes first (a price typed as text) */
export function addContractIssues(
  contract: z.ZodType,
  request: unknown,
  ctx: z.RefinementCtx,
  fieldOf: (requestKey: string) => string = (key) => key,
) {
  const checked = contract.safeParse(request);
  if (checked.success) return;
  for (const issue of checked.error.issues) {
    ctx.addIssue({ code: 'custom', path: [fieldOf(String(issue.path[0] ?? ''))], message: contractText(issue.message) });
  }
}
