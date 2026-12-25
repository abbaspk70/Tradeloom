import { CHAT_MONTHLY_MESSAGES, TENANT_PLANS, type TenantPlan } from '@tradeloom/contracts';

/** The plans offered at signup, in order, with what each gives (docs/design/chatbot.md § 1) */
export const SIGNUP_PLANS: { plan: TenantPlan; label: string; description: string; messages: number }[] = [
  {
    plan: 'chat',
    label: TENANT_PLANS.chat.label,
    description: 'A chatbot on your website that answers from your services, prices, opening hours, questions and web pages.',
    messages: CHAT_MONTHLY_MESSAGES.chat,
  },
  {
    plan: 'chat_pro',
    label: TENANT_PLANS.chat_pro.label,
    description: 'The chatbot with your full catalog in Tradeloom: devices, service types and services with prices.',
    messages: CHAT_MONTHLY_MESSAGES.chat_pro,
  },
  {
    plan: 'tradeloom',
    label: TENANT_PLANS.tradeloom.label,
    description: 'Everything: the catalog, sync to your online store, trade-in and the chatbot.',
    messages: CHAT_MONTHLY_MESSAGES.tradeloom,
  },
];

/** ?plan= of a link to the signup page; anything else is Tradeloom (every feature) */
export function planFromParam(value: string | null): TenantPlan {
  return SIGNUP_PLANS.find((option) => option.plan === value)?.plan ?? 'tradeloom';
}
