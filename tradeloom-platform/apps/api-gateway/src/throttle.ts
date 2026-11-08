import type { ThrottlerModuleOptions } from '@nestjs/throttler';

const MINUTE_MS = 60_000;

/**
 * Requests per client IP (behind a proxy, set TRUST_PROXY so the IP is the client's).
 * The default is generous: screens and exports send a few requests a second at most.
 */
export const THROTTLER_OPTIONS: ThrottlerModuleOptions = {
  throttlers: [{ name: 'default', ttl: MINUTE_MS, limit: 600 }],
};

/** Routes that check a password or send a token: slows down guessing. */
export const PASSWORD_THROTTLE = { default: { ttl: MINUTE_MS, limit: 10 } };

/** The frontend refreshes on every expired access token, so more than a login. */
export const REFRESH_THROTTLE = { default: { ttl: MINUTE_MS, limit: 30 } };
