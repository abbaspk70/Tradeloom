import { describe, expect, it } from 'vitest';
import { featuresOfPath, planAllows } from './plan-features';

describe('featuresOfPath', () => {
  it('names the feature of a screen and its sub-pages', () => {
    expect(featuresOfPath('/entities')).toEqual(['catalog']);
    expect(featuresOfPath('/services/coverage')).toEqual(['catalog']);
    expect(featuresOfPath('/integrations/shopify/abc')).toEqual(['store_sync']);
    expect(featuresOfPath('/trade-in')).toEqual(['trade_in']);
    expect(featuresOfPath('/chat')).toEqual(['chat']);
  });

  it('takes the longest prefix: a trade-in draft is trade-in', () => {
    expect(featuresOfPath('/content-drafts/trade-in/abc')).toEqual(['trade_in']);
    expect(featuresOfPath('/content-drafts/services/abc')).toEqual(['catalog']);
    expect(featuresOfPath('/content-drafts/chat/abc')).toEqual(['chat']);
  });

  it('opens the Drafts list to a catalog or a chat, a service or entity draft only to a catalog', () => {
    expect(planAllows(['chat'], '/content-drafts')).toBe(true);
    expect(planAllows(['chat'], '/content-drafts?kind=chat')).toBe(true);
    expect(planAllows(['chat'], '/content-drafts/services/abc')).toBe(false);
    expect(planAllows(['store_sync'], '/content-drafts')).toBe(false);
    expect(planAllows(['trade_in'], '/content-drafts')).toBe(true);
  });

  it('does not match on a name that only starts the same', () => {
    expect(featuresOfPath('/servicesx')).toBeNull();
    expect(featuresOfPath('/trade-in-old')).toBeNull();
  });

  it('leaves screens of every plan open', () => {
    expect(featuresOfPath('/dashboard')).toBeNull();
    expect(planAllows([], '/settings')).toBe(true);
    expect(planAllows(['chat'], '/nodes')).toBe(false);
    expect(planAllows(['chat', 'catalog'], '/nodes')).toBe(true);
  });
});
