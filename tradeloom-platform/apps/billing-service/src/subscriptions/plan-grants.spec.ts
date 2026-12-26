import { grantsFor, holdsPlan } from './plan-grants';

describe('plan grants', () => {
  const plan = { features: ['chat' as const], monthlyMessages: 1000 };
  const noDeal = { dealMessages: null, dealFeatures: [] };

  it("gives the plan's features and messages in every holding state but a trial", () => {
    for (const state of ['pending', 'active', 'past_due', 'free'] as const) {
      expect(grantsFor({ state, ...noDeal }, plan, 200)).toEqual({
        features: ['chat'],
        chatMessages: 1000,
      });
    }
  });

  it("gives a trial the plan's features and the trial's messages", () => {
    expect(grantsFor({ state: 'trialing', ...noDeal }, plan, 200)).toEqual({
      features: ['chat'],
      chatMessages: 200,
    });
  });

  it("gives a shop's own deal: its messages (also in a trial) and its features", () => {
    const deal = {
      dealMessages: 9000,
      dealFeatures: ['chat' as const, 'catalog' as const],
    };
    expect(grantsFor({ state: 'free', ...deal }, plan, 200)).toEqual({
      features: ['chat', 'catalog'],
      chatMessages: 9000,
    });
    expect(
      grantsFor(
        { state: 'trialing', dealMessages: 500, dealFeatures: [] },
        plan,
        200,
      ),
    ).toEqual({ features: ['chat'], chatMessages: 500 });
  });

  it('gives an ended shop nothing, deal or not', () => {
    expect(holdsPlan('ended')).toBe(false);
    expect(
      grantsFor(
        { state: 'ended', dealMessages: 9000, dealFeatures: ['chat'] },
        plan,
        200,
      ),
    ).toEqual({ features: [], chatMessages: 0 });
  });
});
