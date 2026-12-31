import { DEFAULT_JOB_OPTIONS } from '../events/events.constants';

// Alerts to the operator (docs/tech-debt/observability.md O2, O6): sent by
// notification-service to ALERT_EMAIL, one per kind of error and hour.

export const ALERT_QUEUE = 'alert';

// A completed alert is kept 2 hours: while BullMQ holds its id, the same error in the
// same hour adds nothing (see alertJobId)
export const ALERT_JOB_OPTIONS = {
  attempts: DEFAULT_JOB_OPTIONS.attempts,
  backoff: { type: 'exponential' as const, delay: 30_000 },
  removeOnComplete: { age: 2 * 60 * 60 },
  removeOnFail: { age: 7 * 24 * 60 * 60 },
};

export type AlertKind = 'server_error' | 'job_failed' | 'browser_error';

export interface AlertJob {
  kind: AlertKind;
  /** The app that raised it, e.g. auth-service */
  service: string;
  /** The error as the logs have it (getErrorMessage: no Prisma query values) */
  message: string;
  /** job_failed: the queue and the job's name */
  queue?: string;
  jobName?: string;
  /** Ids only, never names or addresses */
  tenantId?: string;
  resourceId?: string;
  correlationId?: string;
  /** browser_error: the screen's path (no query, ids taken out) and how it broke */
  path?: string;
  browserKind?: string;
  /** ISO time it was raised */
  at: string;
}
