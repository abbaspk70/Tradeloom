import { describe, expect, it } from 'vitest';
import { readConfig } from './config';

describe('readConfig', () => {
  it('reads the address and token, without a trailing slash', () => {
    expect(
      readConfig({
        TRADELOOM_API_URL: 'http://localhost:4000/api/',
        TRADELOOM_API_TOKEN: ' tl_pat_abc ',
      }),
    ).toEqual({ apiUrl: 'http://localhost:4000/api', token: 'tl_pat_abc' });
  });

  it('has no defaults: both are required', () => {
    expect(() => readConfig({ TRADELOOM_API_TOKEN: 'tl_pat_abc' })).toThrow(
      'TRADELOOM_API_URL is not set',
    );
    expect(() =>
      readConfig({ TRADELOOM_API_URL: 'http://localhost:4000/api' }),
    ).toThrow('TRADELOOM_API_TOKEN is not set');
  });

  it('refuses anything but a personal access token and an http(s) address', () => {
    expect(() =>
      readConfig({
        TRADELOOM_API_URL: 'http://localhost:4000/api',
        TRADELOOM_API_TOKEN: 'eyJhbGciOi.jwt',
      }),
    ).toThrow('personal access token');
    expect(() =>
      readConfig({
        TRADELOOM_API_URL: 'file:///etc',
        TRADELOOM_API_TOKEN: 'tl_pat_abc',
      }),
    ).toThrow('http(s)');
  });
});
