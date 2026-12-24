import { describe, expect, it } from 'vitest';
import { featureOfPath, planAllows } from './plan-features';

describe('featureOfPath', () => {
  it('names the feature of a screen and its sub-pages', () => {
    expect(featureOfPath('/entities')).toBe('catalog');
    expect(featureOfPath('/services/coverage')).toBe('catalog');
    expect(featureOfPath('/integrations/shopify/abc')).toBe('store_sync');
    expect(featureOfPath('/trade-in')).toBe('trade_in');
    expect(featureOfPath('/chat')).toBe('chat');
  });

  it('takes the longest prefix: a trade-in draft is trade-in', () => {
    expect(featureOfPath('/content-drafts/trade-in/abc')).toBe('trade_in');
    expect(featureOfPath('/content-drafts/services/abc')).toBe('catalog');
  });

  it('does not match on a name that only starts the same', () => {
    expect(featureOfPath('/servicesx')).toBeNull();
    expect(featureOfPath('/trade-in-old')).toBeNull();
  });

  it('leaves screens of every plan open', () => {
    expect(featureOfPath('/dashboard')).toBeNull();
    expect(planAllows([], '/settings')).toBe(true);
    expect(planAllows(['chat'], '/nodes')).toBe(false);
    expect(planAllows(['chat', 'catalog'], '/nodes')).toBe(true);
  });
});
