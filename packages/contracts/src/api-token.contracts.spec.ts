import { ApiTokenScopesSchema, toggleScope } from './api-token.contracts';

describe('API token scopes', () => {
  it('needs services:draft for prices:draft', () => {
    expect(
      ApiTokenScopesSchema.safeParse(['content:read', 'prices:draft']).success,
    ).toBe(false);
    expect(
      ApiTokenScopesSchema.safeParse([
        'content:read',
        'services:draft',
        'prices:draft',
      ]).success,
    ).toBe(true);
  });

  it('refuses the old content:draft and repeats', () => {
    expect(
      ApiTokenScopesSchema.safeParse(['content:read', 'content:draft']).success,
    ).toBe(false);
    expect(
      ApiTokenScopesSchema.safeParse(['content:read', 'content:read']).success,
    ).toBe(false);
  });

  it('toggleScope ticks services with prices and unticks prices with services', () => {
    expect(toggleScope(['content:read'], 'prices:draft')).toEqual([
      'content:read',
      'services:draft',
      'prices:draft',
    ]);
    expect(
      toggleScope(
        ['content:read', 'services:draft', 'prices:draft'],
        'services:draft',
      ),
    ).toEqual(['content:read']);
    expect(
      toggleScope(
        ['content:read', 'services:draft', 'prices:draft'],
        'prices:draft',
      ),
    ).toEqual(['content:read', 'services:draft']);
  });
});
