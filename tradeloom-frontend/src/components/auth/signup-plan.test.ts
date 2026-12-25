import { describe, expect, it } from 'vitest';
import { TENANT_PLANS } from '@tradeloom/contracts';
import { SIGNUP_PLANS, planFromParam } from './signup-plan';

describe('planFromParam', () => {
  it('takes a known plan from the link and Tradeloom otherwise', () => {
    expect(planFromParam('chat')).toBe('chat');
    expect(planFromParam('chat_pro')).toBe('chat_pro');
    expect(planFromParam(null)).toBe('tradeloom');
    expect(planFromParam('enterprise')).toBe('tradeloom');
  });
});

describe('SIGNUP_PLANS', () => {
  it('offers every plan once', () => {
    expect(SIGNUP_PLANS.map((option) => option.plan).sort()).toEqual(Object.keys(TENANT_PLANS).sort());
  });
});
