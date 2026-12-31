import { Logger } from '@nestjs/common';
import { Queue, type Job } from 'bullmq';
import { createHash } from 'crypto';
import { REDIS_CONFIG } from '../events/events.constants';
import { getCorrelationId } from '../correlation/correlation-context';
import { getErrorMessage } from '../utils/error-message';
import { withoutAddresses } from '../utils/without-addresses';
import {
  ALERT_JOB_OPTIONS,
  ALERT_QUEUE,
  type AlertJob,
  type AlertKind,
} from './alert.types';

const logger = new Logger('Alerts');

// Created on the first alert: most processes never raise one
let alertQueue: Queue<AlertJob> | null = null;
function queue(): Queue<AlertJob> {
  alertQueue ??= new Queue<AlertJob>(ALERT_QUEUE, {
    connection: {
      host: REDIS_CONFIG.host,
      port: REDIS_CONFIG.port,
      password: REDIS_CONFIG.password,
    },
  });
  return alertQueue;
}

/**
 * The same kind of error in the same hour gets the same id, and BullMQ adds nothing
 * for an id it still holds: one email per kind of error and hour. Digits and ids are
 * taken out of the message first, so "job 123 failed" and "job 124 failed" are one kind.
 * BullMQ refuses ids with a colon.
 */
export function alertJobId(
  alert: Pick<
    AlertJob,
    'kind' | 'service' | 'message' | 'queue' | 'path' | 'at'
  >,
): string {
  const shape = alert.message
    .replace(
      /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi,
      '#',
    )
    .replace(/\d+/g, '#');
  const fingerprint = createHash('sha256')
    .update(`${alert.queue ?? ''}\n${alert.path ?? ''}\n${shape}`)
    .digest('hex')
    .slice(0, 16);
  // The UTC hour (2026-12-30T14): a window for repeats, not a calendar rule
  const hour = alert.at.slice(0, 13);
  return `${alert.service}-${alert.kind}-${fingerprint}-${hour}`;
}

/**
 * Queues an alert for the operator. Best effort (observability): a failure to queue is
 * logged and never fails the caller, which is already handling an error.
 */
export function raiseAlert(
  kind: AlertKind,
  service: string,
  error: unknown,
  details: Pick<
    AlertJob,
    | 'queue'
    | 'jobName'
    | 'tenantId'
    | 'resourceId'
    | 'correlationId'
    | 'path'
    | 'browserKind'
  > = {},
): void {
  const alert: AlertJob = {
    kind,
    service,
    // The logs may quote an address (an SMTP error); an alert never does
    message: withoutAddresses(getErrorMessage(error, String(error))),
    ...details,
    correlationId: details.correlationId ?? getCorrelationId(),
    at: new Date().toISOString(),
  };
  queue()
    .add(kind, alert, { ...ALERT_JOB_OPTIONS, jobId: alertJobId(alert) })
    .catch((queueError: unknown) =>
      logger.warn({
        event: 'alert_not_queued',
        kind,
        service,
        error: getErrorMessage(queueError),
      }),
    );
}

/** A job's data fields an alert may name: ids only */
interface JobIds {
  tenantId?: unknown;
  resourceId?: unknown;
  correlationId?: unknown;
}

const idOf = (value: unknown): string | undefined =>
  typeof value === 'string' ? value : undefined;

/**
 * For a worker's `failed` event: raises `job_failed` when this was the job's last attempt
 * (O6). Earlier attempts are retries and raise nothing.
 */
export function alertOnFinalFailure(
  service: string,
  queueName: string,
  job: Job | undefined,
  error: unknown,
): void {
  if (!job || job.attemptsMade < (job.opts.attempts ?? 1)) return;
  const data = (
    typeof job.data === 'object' && job.data !== null ? job.data : {}
  ) as JobIds;
  raiseAlert('job_failed', service, error, {
    queue: queueName,
    jobName: job.name,
    tenantId: idOf(data.tenantId),
    resourceId: idOf(data.resourceId),
    // The failed event runs outside the job's context: the id the job carries
    correlationId: idOf(data.correlationId),
  });
}
