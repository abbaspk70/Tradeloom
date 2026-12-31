import { describe, expect, it } from 'vitest';
import { EMPTY_INVITE, inviteExpired, inviteFormSchema } from './team-form';

describe('inviteFormSchema', () => {
  it('needs a name and a valid address, each on its field', () => {
    expect(inviteFormSchema.safeParse({ ...EMPTY_INVITE, firstName: 'Alva', lastName: 'Berg', email: 'alva@example.se' }).success).toBe(true);
    const result = inviteFormSchema.safeParse({ ...EMPTY_INVITE, firstName: ' ', lastName: 'Berg', email: 'alva' });
    expect(result.error?.issues.map((issue) => issue.path[0]).sort()).toEqual(['email', 'firstName']);
  });
});

describe('inviteExpired', () => {
  it('is expired from the moment its link stops working', () => {
    const now = new Date('2026-12-31T12:00:00.000Z');
    expect(inviteExpired('2026-12-31T12:00:00.000Z', now)).toBe(true);
    expect(inviteExpired('2027-01-01T12:00:00.000Z', now)).toBe(false);
  });
});
