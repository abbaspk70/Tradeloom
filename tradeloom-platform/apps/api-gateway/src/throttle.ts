import type { ThrottlerModuleOptions } from '@nestjs/throttler';

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;

/** New shops per client IP an hour (docs/design/signup-approval.md) */
export const SIGNUPS_PER_HOUR = 5;

/**
 * The hourly signup limit: SIGNUP_LIMIT_PER_HOUR raises it where one IP signs up many
 * shops (test stacks); the server pins it empty, so it is SIGNUPS_PER_HOUR there.
 */
export function signupsPerHour(): number {
  const configured = Number(process.env.SIGNUP_LIMIT_PER_HOUR);
  return Number.isInteger(configured) && configured > 0
    ? configured
    : SIGNUPS_PER_HOUR;
}

/**
 * Requests per client IP (behind a proxy, set TRUST_PROXY so the IP is the client's).
 * The default is generous: screens and exports send a few requests a second at most.
 */
export const THROTTLER_OPTIONS: ThrottlerModuleOptions = {
  throttlers: [
    { name: 'default', ttl: MINUTE_MS, limit: 600 },
    // Named so a route can set an hourly limit; as the default it is the minute's kept for an hour
    { name: 'hour', ttl: HOUR_MS, limit: 600 * 60 },
  ],
};

/** Routes that check a password or send a token: slows down guessing. */
export const PASSWORD_THROTTLE = { default: { ttl: MINUTE_MS, limit: 10 } };

/** Signup: a password route, and a few new shops an hour per IP (spam signups) */
export const SIGNUP_THROTTLE = {
  ...PASSWORD_THROTTLE,
  hour: { ttl: HOUR_MS, limit: signupsPerHour },
};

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

/** A demo's page (go-to-market.md → M3b), per IP: opening it now and then, never guessing links */
export const DEMO_LINK_PAGE_THROTTLE = {
  default: { ttl: MINUTE_MS, limit: 20 },
};

/** A screen's error reports, per browser IP: a broken screen in a loop, never a flood */
export const CLIENT_ERROR_THROTTLE = { default: { ttl: MINUTE_MS, limit: 10 } };
