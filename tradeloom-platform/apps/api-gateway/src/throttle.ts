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

/** The chat widget, per visitor IP: a fast typist, never a script (chat-service also limits per conversation) */
export const WIDGET_MESSAGE_THROTTLE = {
  default: { ttl: MINUTE_MS, limit: 20 },
};
export const WIDGET_LEAD_THROTTLE = { default: { ttl: MINUTE_MS, limit: 5 } };
/** Thumbs on answers: a visitor changing their mind, never a script */
export const WIDGET_FEEDBACK_THROTTLE = {
  default: { ttl: MINUTE_MS, limit: 30 },
};
export const WIDGET_CONFIG_THROTTLE = {
  default: { ttl: MINUTE_MS, limit: 60 },
};
