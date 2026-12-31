import { describe, expect, it } from 'vitest';
import { tenantKey } from './keys';

describe('tenantKey', () => {
  it('starts with the tenant, so two shops never share a cache entry', () => {
    expect(tenantKey('t1', 'frame', 'newLeads')).toEqual(['tenant', 't1', 'frame', 'newLeads']);
    expect(tenantKey('t1', 'x')).not.toEqual(tenantKey('t2', 'x'));
  });
});
