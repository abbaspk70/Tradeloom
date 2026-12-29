import { TokenResponseSchema, UserResponseSchema } from './auth.responses';

const user = {
  id: 'u1',
  email: 'a@example.com',
  firstName: 'A',
  lastName: 'B',
  role: 'TENANT_ADMIN',
  isOwner: true,
  isActive: true,
  lastLoginAt: null,
  emailVerifiedAt: null,
  language: 'sv',
  createdAt: '2026-10-01T10:00:00.000Z',
  updatedAt: '2026-10-01T10:00:00.000Z',
  tenantId: 't1',
};

describe('auth responses', () => {
  it('accepts the user without a password hash', () => {
    expect(UserResponseSchema.safeParse(user).error).toBeUndefined();
  });

  it('flags a user response that leaks the password hash', () => {
    expect(
      UserResponseSchema.safeParse({ ...user, password: '$2b$10$hash' })
        .success,
    ).toBe(false);
  });

  it('accepts a token pair', () => {
    expect(
      TokenResponseSchema.safeParse({
        accessToken: 'a.b.c',
        refreshToken: 'r',
        expiresIn: 900,
      }).error,
    ).toBeUndefined();
  });
});
