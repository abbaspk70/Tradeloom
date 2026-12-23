import { SIGNUP_PENDING_MESSAGE, tenantAccessRefusal } from './tenant-access';

describe('tenantAccessRefusal', () => {
  it('lets the people of an approved, active shop in', () => {
    expect(
      tenantAccessRefusal({ approval: 'approved', isActive: true }),
    ).toBeNull();
  });

  it('refuses a shop waiting for approval, a rejected one and a deactivated one', () => {
    expect(tenantAccessRefusal({ approval: 'pending', isActive: true })).toBe(
      SIGNUP_PENDING_MESSAGE,
    );
    expect(
      tenantAccessRefusal({ approval: 'rejected', isActive: true }),
    ).toMatch(/not approved/);
    expect(
      tenantAccessRefusal({ approval: 'approved', isActive: false }),
    ).toMatch(/deactivated/);
  });
});
