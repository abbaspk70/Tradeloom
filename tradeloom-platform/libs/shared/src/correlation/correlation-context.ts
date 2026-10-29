import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';

/**
 * Correlation id of the HTTP request (or queue job) being handled. The gateway
 * assigns it, `message$` copies it into every TCP payload, `CorrelationInterceptor`
 * restores it in the receiving service, `EventBusService` copies it into job data and
 * the workers restore it per job. `CorrelationLogger` prints it on every log line.
 */
export const CORRELATION_ID_HEADER = 'x-correlation-id';

/** TCP payload key and queue job data key that carry the id between processes. */
export const CORRELATION_ID_KEY = 'correlationId';

interface CorrelationContext {
  correlationId: string;
}

const storage = new AsyncLocalStorage<CorrelationContext>();

// Caller-supplied ids end up in log lines: accept only a short, plain token
const VALID_CORRELATION_ID = /^[A-Za-z0-9._-]{8,64}$/;

/** A valid incoming id, or a fresh one. */
export function normalizeCorrelationId(value: unknown): string {
  return typeof value === 'string' && VALID_CORRELATION_ID.test(value)
    ? value
    : randomUUID();
}

export function getCorrelationId(): string | undefined {
  return storage.getStore()?.correlationId;
}

/** Runs fn with the given id (or a fresh one when missing/invalid) as the current id. */
export function runWithCorrelationId<T>(id: unknown, fn: () => T): T {
  return storage.run({ correlationId: normalizeCorrelationId(id) }, fn);
}

/** Adds the current id to an outgoing TCP payload or job data. */
export function withCorrelationId<T extends object>(value: T): T {
  const correlationId = getCorrelationId();
  return correlationId
    ? { ...value, [CORRELATION_ID_KEY]: correlationId }
    : value;
}

/** Removes the id from a received payload (handlers never see it) and returns it. */
export function takeCorrelationId(payload: unknown): unknown {
  if (
    !payload ||
    typeof payload !== 'object' ||
    !(CORRELATION_ID_KEY in payload)
  ) {
    return undefined;
  }
  const record = payload as Record<string, unknown>;
  const id = record[CORRELATION_ID_KEY];
  delete record[CORRELATION_ID_KEY];
  return id;
}

/** Runs fn with the correlation id stored in a queue job's data (BullMQ workers). */
export function runInJobContext<T>(jobData: unknown, fn: () => T): T {
  const id =
    jobData && typeof jobData === 'object'
      ? (jobData as Record<string, unknown>)[CORRELATION_ID_KEY]
      : undefined;
  return runWithCorrelationId(id, fn);
}
