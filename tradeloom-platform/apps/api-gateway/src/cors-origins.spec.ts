import { corsOrigins, DEV_CORS_ORIGINS } from './cors-origins';

describe('corsOrigins', () => {
  it('takes the configured origins, trimmed', () => {
    expect(
      corsOrigins({
        CORS_ORIGINS: 'https://app.example.com, https://admin.example.com,',
        NODE_ENV: 'production',
      }),
    ).toEqual(['https://app.example.com', 'https://admin.example.com']);
  });

  it('refuses to start in production without them, never allowing any origin', () => {
    expect(() => corsOrigins({ NODE_ENV: 'production' })).toThrow(
      'CORS_ORIGINS must be set in production',
    );
    expect(() =>
      corsOrigins({ CORS_ORIGINS: ' , ', NODE_ENV: 'production' }),
    ).toThrow();
  });

  it('allows the dev frontend outside production', () => {
    expect(corsOrigins({})).toEqual(DEV_CORS_ORIGINS);
    expect(corsOrigins({ NODE_ENV: 'development' })).toEqual(DEV_CORS_ORIGINS);
  });
});
