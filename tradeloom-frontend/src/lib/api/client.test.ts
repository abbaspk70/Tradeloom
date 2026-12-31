// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, fetchApi } from './client';

const TOKENS = { accessToken: 'old-access', refreshToken: 'refresh', expiresIn: 900 };
const NEW_TOKENS = { accessToken: 'new-access', refreshToken: 'refresh-2', expiresIn: 900 };

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

/** fetch answering each call in turn, recording the addresses and Authorization headers */
function answers(...replies: Response[]) {
  const calls: { url: string; authorization?: string }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit = {}) => {
      calls.push({ url, authorization: (init.headers as Record<string, string> | undefined)?.Authorization });
      const reply = replies.shift();
      if (!reply) throw new Error(`No answer left for ${url}`);
      return reply;
    }),
  );
  return calls;
}

describe('fetchApi after a 401', () => {
  let href: string;
  beforeEach(() => {
    localStorage.setItem('auth_tokens', JSON.stringify(TOKENS));
    href = '';
    vi.spyOn(window, 'location', 'get').mockReturnValue({
      set href(value: string) {
        href = value;
      },
      get href() {
        return href;
      },
    } as Location);
  });
  afterEach(() => {
    localStorage.clear();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('refreshes the tokens and sends the request again', async () => {
    const calls = answers(json(401, { statusCode: 401, message: 'Unauthorized' }), json(200, NEW_TOKENS), json(200, { ok: true }));
    await expect(fetchApi('/team', { token: 'old-access' })).resolves.toEqual({ ok: true });
    expect(calls.map((call) => call.url.replace(/^.*\/api/, ''))).toEqual(['/team', '/auth/refresh', '/team']);
    expect(calls[2].authorization).toBe('Bearer new-access');
    expect(JSON.parse(localStorage.getItem('auth_tokens') ?? '{}')).toEqual(NEW_TOKENS);
  });

  it('gives the screen the retried request’s own error and keeps the session (a wrong current password)', async () => {
    const wrong = { statusCode: 401, message: 'Current password is incorrect', error: 'Unauthorized', code: 'wrongCurrentPassword' };
    answers(json(401, wrong), json(200, NEW_TOKENS), json(401, wrong));
    const error = await fetchApi('/auth/password', { method: 'PUT', token: 'old-access' }).catch((err: unknown) => err);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).code).toBe('wrongCurrentPassword');
    expect(localStorage.getItem('auth_tokens')).not.toBeNull();
    expect(href).toBe('');
  });

  it('ends the session when the refresh fails', async () => {
    answers(json(401, { statusCode: 401, message: 'Unauthorized' }), json(401, { statusCode: 401, message: 'Invalid refresh token' }));
    await expect(fetchApi('/team', { token: 'old-access' })).rejects.toBeInstanceOf(ApiError);
    expect(localStorage.getItem('auth_tokens')).toBeNull();
    expect(href).toBe('/login');
  });
});
