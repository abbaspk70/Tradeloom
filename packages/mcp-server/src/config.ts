import { API_TOKEN_PREFIX } from '@tradeloom/contracts';

export interface Config {
  /** The gateway's API root, e.g. http://localhost:4000/api */
  apiUrl: string;
  /** A personal access token (Settings → API tokens); null for the public sign-in calls */
  token: string | null;
  /** Hosted: the client's IP, so the gateway's rate limits count per person, not per connector */
  forwardedFor?: string;
}

/**
 * Reads the gateway address and the token from the environment. Both are required:
 * the connector never has a default token or talks to an address it was not given.
 */
export function readConfig(env: NodeJS.ProcessEnv): Config {
  const apiUrl = env.TRADELOOM_API_URL?.trim();
  const token = env.TRADELOOM_API_TOKEN?.trim();
  if (!apiUrl)
    throw new Error(
      'TRADELOOM_API_URL is not set (e.g. http://localhost:4000/api)',
    );
  if (!/^https?:\/\/[^/]/.test(apiUrl))
    throw new Error('TRADELOOM_API_URL must be an http(s) address');
  if (!token)
    throw new Error(
      'TRADELOOM_API_TOKEN is not set (create one in Settings → API tokens)',
    );
  if (!token.startsWith(API_TOKEN_PREFIX)) {
    throw new Error(
      `TRADELOOM_API_TOKEN must be a personal access token (${API_TOKEN_PREFIX}…)`,
    );
  }
  return { apiUrl: apiUrl.replace(/\/+$/, ''), token };
}
