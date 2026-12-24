import {
  SetTenantFeaturesSchema,
  TENANT_PLANS,
  planOf,
} from './plans.contracts';

describe('plans', () => {
  it('names the plan whose features are exactly the given ones, in any order', () => {
    expect(planOf(['chat'])).toBe('chat');
    expect(planOf(['catalog', 'chat'])).toBe('chat_pro');
    expect(planOf(['trade_in', 'store_sync', 'catalog', 'chat'])).toBe(
      'tradeloom',
    );
    expect(planOf(TENANT_PLANS.tradeloom.features)).toBe('tradeloom');
  });

  it('calls any other set custom', () => {
    expect(planOf(['catalog'])).toBeNull();
    expect(planOf([])).toBeNull();
  });

  it('takes each known feature once', () => {
    expect(SetTenantFeaturesSchema.safeParse({ features: [] }).success).toBe(
      true,
    );
    expect(
      SetTenantFeaturesSchema.safeParse({ features: ['chat', 'chat'] }).success,
    ).toBe(false);
    expect(
      SetTenantFeaturesSchema.safeParse({ features: ['billing'] }).success,
    ).toBe(false);
    expect(
      SetTenantFeaturesSchema.safeParse({ features: ['chat'], plan: 'x' })
        .success,
    ).toBe(false);
  });
});
