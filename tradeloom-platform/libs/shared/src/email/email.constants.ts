import { DEFAULT_JOB_OPTIONS } from '../events/events.constants';

export const EMAIL_QUEUE = 'email';

// How long a failed email job is kept: "Send again" works until then
export const FAILED_EMAIL_KEPT_SECONDS = 7 * 24 * 60 * 60;

// Email jobs hold an address and a name: gone once sent, a failed one after 7 days
// (sync jobs keep their failures for debugging; these must not)
export const EMAIL_JOB_OPTIONS = {
  attempts: DEFAULT_JOB_OPTIONS.attempts,
  backoff: { type: 'exponential' as const, delay: 30_000 },
  removeOnComplete: true,
  removeOnFail: { age: FAILED_EMAIL_KEPT_SECONDS },
};
