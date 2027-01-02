import {
  CreatePlanSchema,
  PlanKeySchema,
  SaveBillingSettingsSchema,
  SavePlanSchema,
  SetPlanPricesSchema,
} from './plans.contracts';

const plan = {
  name: 'Chat',
  features: ['chat'],
  monthlyMessages: 1000,
  chatServices: 200,
  offered: true,
};
const prices = [
  { currency: 'SEK', interval: 'month', amount: 49500 },
  { currency: 'EUR', interval: 'month', amount: 4500 },
];

describe('plans as data', () => {
  it('takes a plan with each known feature once', () => {
    expect(SavePlanSchema.safeParse(plan).success).toBe(true);
    expect(SavePlanSchema.safeParse({ ...plan, features: [] }).success).toBe(
      true,
    );
    for (const bad of [
      { features: ['chat', 'chat'] },
      { features: ['billing'] },
      { monthlyMessages: -1 },
      { monthlyMessages: 1.5 },
      { chatServices: 5001 },
      { chatServices: -1 },
      { name: ' ' },
      { key: 'chat' },
    ]) {
      expect(SavePlanSchema.safeParse({ ...plan, ...bad }).success).toBe(false);
    }
  });

  it('makes a new plan with a key of lower-case letters, digits and _', () => {
    expect(
      CreatePlanSchema.safeParse({ ...plan, key: 'chat_2027', prices }).success,
    ).toBe(true);
    for (const key of ['Chat', '2chat', 'c', 'chat-pro', 'a'.repeat(41)]) {
      expect(PlanKeySchema.safeParse(key).success).toBe(false);
    }
  });

  it('takes prices in minor units, one per currency and interval', () => {
    expect(SetPlanPricesSchema.safeParse({ prices }).success).toBe(true);
    expect(SetPlanPricesSchema.safeParse({ prices: [] }).success).toBe(false);
    expect(
      SetPlanPricesSchema.safeParse({ prices: [prices[0], prices[0]] }).success,
    ).toBe(false);
    expect(
      SetPlanPricesSchema.safeParse({
        prices: [{ ...prices[0], amount: 495.5 }],
      }).success,
    ).toBe(false);
    expect(
      SetPlanPricesSchema.safeParse({
        prices: [{ ...prices[0], currency: 'USD' }],
      }).success,
    ).toBe(false);
  });

  it('keeps the billing settings within sensible limits', () => {
    const settings = {
      trialDays: 14,
      trialMessages: 200,
      graceDays: 7,
      packMessages: 1000,
      packPriceSek: 14900,
      packPriceEur: 1400,
      approveSignupsByHand: true,
      priceNoticeDays: 30,
    };
    expect(SaveBillingSettingsSchema.safeParse(settings).success).toBe(true);
    expect(
      SaveBillingSettingsSchema.safeParse({ ...settings, trialDays: 91 })
        .success,
    ).toBe(false);
    expect(
      SaveBillingSettingsSchema.safeParse({ ...settings, packMessages: 0 })
        .success,
    ).toBe(false);
    expect(
      SaveBillingSettingsSchema.safeParse({ ...settings, priceNoticeDays: 0 })
        .success,
    ).toBe(false);
  });
});
