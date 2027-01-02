import { describe, expect, it } from 'vitest';
import type { OfferedPlan } from '@tradeloom/contracts';
import { planFromParam, planIncludes } from './signup-plan';

const plan = (key: string, features: OfferedPlan['features'] = ['chat']): OfferedPlan => ({
  key,
  name: key,
  features,
  monthlyMessages: 1000, chatServices: 200,
  prices: [],
});

describe('planFromParam', () => {
  const plans = [plan('tradeloom'), plan('chat'), plan('chat_pro')];
  it('takes an offered plan from the link and the default plan otherwise', () => {
    expect(planFromParam('chat', plans)).toBe('chat');
    expect(planFromParam('chat_pro', plans)).toBe('chat_pro');
    expect(planFromParam(null, plans)).toBe('tradeloom');
    expect(planFromParam('enterprise', plans)).toBe('tradeloom');
  });
  it('falls back to the first offered plan when the default is not offered', () => {
    expect(planFromParam(null, [plan('chat'), plan('chat_pro')])).toBe('chat');
  });
});

describe('planIncludes', () => {
  it('names the features in order', () => {
    expect(planIncludes(plan('x', ['chat', 'trade_in']))).toBe('Chat, Trade-in');
  });
});
