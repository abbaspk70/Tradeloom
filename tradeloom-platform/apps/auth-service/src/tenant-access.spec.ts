import { tenantAccessRefusal } from './tenant-access';

describe('tenantAccessRefusal', () => {
  it('lets the people of an approved, active shop in', () => {
    expect(
      tenantAccessRefusal({ approval: 'approved', isActive: true }),
    ).toBeNull();
  });

  it('refuses a shop waiting for approval, a rejected one and a deactivated one', () => {
    expect(tenantAccessRefusal({ approval: 'pending', isActive: true })).toBe(
      'signupPending',
    );
    expect(tenantAccessRefusal({ approval: 'rejected', isActive: true })).toBe(
      'signupRejected',
    );
    expect(tenantAccessRefusal({ approval: 'approved', isActive: false })).toBe(
      'shopDeactivated',
    );
  });
});
