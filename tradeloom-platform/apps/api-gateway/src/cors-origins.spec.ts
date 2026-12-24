import {
  corsOptions,
  corsOrigins,
  DEV_CORS_ORIGINS,
  WIDGET_PATH_PREFIX,
} from './cors-origins';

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

describe('corsOptions', () => {
  const env = {
    CORS_ORIGINS: 'https://app.example.com',
    NODE_ENV: 'production',
  };
  const optionsFor = (url: string) => {
    let result: unknown;
    corsOptions(env)({ url }, (error, options) => {
      expect(error).toBeNull();
      result = options;
    });
    return result as { origin: unknown; credentials: boolean };
  };

  it("keeps the app's origins and credentials on every app route", () => {
    expect(optionsFor('/api/chat/settings')).toMatchObject({
      origin: ['https://app.example.com'],
      credentials: true,
    });
    expect(optionsFor('/api/chat/widgetx')).toMatchObject({
      credentials: true,
    });
  });

  it("lets any website call the widget's routes, without credentials", () => {
    expect(optionsFor(`${WIDGET_PATH_PREFIX}messages`)).toMatchObject({
      origin: true,
      credentials: false,
    });
  });
});
