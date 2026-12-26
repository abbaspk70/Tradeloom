import { grantsFor, holdsPlan, PLAN_MESSAGE_STATES } from './plan-grants';

describe('plan grants', () => {
  const plan = { features: ['chat' as const], monthlyMessages: 1000 };

  it("gives the plan's features and messages in every holding state but a trial", () => {
    for (const state of PLAN_MESSAGE_STATES) {
      expect(grantsFor(state, plan, 200)).toEqual({
        features: ['chat'],
        chatMessages: 1000,
      });
    }
  });

  it("gives a trial the plan's features and the trial's messages", () => {
    expect(grantsFor('trialing', plan, 200)).toEqual({
      features: ['chat'],
      chatMessages: 200,
    });
  });

  it('gives an ended shop nothing', () => {
    expect(holdsPlan('ended')).toBe(false);
    expect(grantsFor('ended', plan, 200)).toEqual({
      features: [],
      chatMessages: 0,
    });
  });
});
