import { CreateDemoSchema, DemoSuggestionsSchema, HandOverDemoSchema, MAX_CHAT_SUGGESTIONS } from '@tradeloom/contracts';
import { z } from 'zod';
import { withContract } from '@/lib/form-contract';
import type { CreateDemoData, Demo, DemoSiteRead, DemoSuggestionsData, HandOverDemoData } from '@/types';

// The owner area's Demos (docs/design/go-to-market.md → M3): the New demo and Hand over forms on
// the form pattern, checked by the contracts the gateway checks, and a demo's state

const DAY_MS = 24 * 60 * 60 * 1000;

const demoFields = z.object({ website: z.string(), name: z.string() });
export type DemoForm = z.infer<typeof demoFields>;
export const NEW_DEMO_FORM: DemoForm = { website: 'https://', name: '' };

/** An empty name: the website's host name */
export function toDemoRequest(form: DemoForm): CreateDemoData {
  return { website: form.website.trim(), name: form.name.trim() || null };
}
export const demoFormSchema = withContract(demoFields, CreateDemoSchema, toDemoRequest);

const handOverFields = z.object({ email: z.string(), firstName: z.string(), lastName: z.string(), plan: z.string() });
export type HandOverForm = z.infer<typeof handOverFields>;
export const handOverForm = (plan: string): HandOverForm => ({ email: '', firstName: '', lastName: '', plan });

export function toHandOverRequest(form: HandOverForm): HandOverDemoData {
  return { email: form.email.trim(), firstName: form.firstName.trim(), lastName: form.lastName.trim(), plan: form.plan };
}
export const handOverFormSchema = withContract(handOverFields, HandOverDemoSchema, toHandOverRequest);

export type DemoState = { key: 'demo'; daysLeft: number } | { key: 'handedOver'; expiresAt: string } | { key: 'handOverExpired' };

/** Waiting for the owner's answer while the invitation is open, else the days until it is deleted */
export function demoState(demo: Pick<Demo, 'demoUntil' | 'handOver'>, now = new Date()): DemoState {
  if (demo.handOver) {
    return new Date(demo.handOver.expiresAt) > now ? { key: 'handedOver', expiresAt: demo.handOver.expiresAt } : { key: 'handOverExpired' };
  }
  return { key: 'demo', daysLeft: Math.max(0, Math.ceil((new Date(demo.demoUntil).getTime() - now.getTime()) / DAY_MS)) };
}

const STORE_NAMES = { shopify: 'Shopify', woocommerce: 'WooCommerce' } as const;

/** The toast's ending when the site is an online store whose products the bot now searches live */
export function storeNote(store: DemoSiteRead['store']): string {
  return store ? `; it searches the ${STORE_NAMES[store]} store’s products live` : '';
}

// The demo link's page (go-to-market.md → M3b): the questions offered under the greeting, one
// field each, empty ones left out
const suggestionFields = z.object({ questions: z.array(z.string()).length(MAX_CHAT_SUGGESTIONS) });
export type SuggestionsForm = z.infer<typeof suggestionFields>;
export const suggestionsForm = (saved: readonly string[]): SuggestionsForm => ({
  questions: Array.from({ length: MAX_CHAT_SUGGESTIONS }, (_, index) => saved[index] ?? ''),
});
export function toSuggestionsRequest(form: SuggestionsForm): DemoSuggestionsData {
  return { suggestions: form.questions.map((question) => question.trim()).filter(Boolean) };
}
export const suggestionsFormSchema = withContract(suggestionFields, DemoSuggestionsSchema, toSuggestionsRequest);

/** The page's address: the secret in the fragment, so it never reaches a server's log */
export const demoLinkUrl = (origin: string, secret: string) => `${origin}/prova#${secret}`;
