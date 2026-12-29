import type { Job } from 'bullmq';
import type { AlertJob } from './alert.types';

type AddCall = [string, AlertJob, { jobId: string }];

const mockAdd = jest.fn().mockResolvedValue(undefined);
jest.mock('bullmq', () => ({ Queue: jest.fn(() => ({ add: mockAdd })) }));

import { alertJobId, alertOnFinalFailure, raiseAlert } from './raise-alert';
import { ALERT_JOB_OPTIONS } from './alert.types';
import { runWithCorrelationId } from '../correlation/correlation-context';

const at = '2026-12-30T14:05:09.000Z';
const base = { kind: 'server_error' as const, service: 'auth-service', at };

describe('alertJobId', () => {
  it('is one id for the same kind of error in the same hour', () => {
    expect(
      alertJobId({
        ...base,
        message: 'Job 123 failed for 0f8fad5b-d9cb-469f-a165-70867728950e',
      }),
    ).toBe(
      alertJobId({
        ...base,
        message: 'Job 9 failed for 7c9e6679-7425-40de-944b-e07fc1f90ae7',
        at: '2026-12-30T14:59:00.000Z',
      }),
    );
  });

  it('differs by message, service, kind, queue and hour, and holds no colon', () => {
    const id = alertJobId({ ...base, message: 'boom' });
    expect(id).not.toContain(':');
    expect(alertJobId({ ...base, message: 'other' })).not.toBe(id);
    expect(
      alertJobId({ ...base, service: 'chat-service', message: 'boom' }),
    ).not.toBe(id);
    expect(
      alertJobId({ ...base, kind: 'job_failed', message: 'boom' }),
    ).not.toBe(id);
    expect(alertJobId({ ...base, queue: 'email', message: 'boom' })).not.toBe(
      id,
    );
    expect(
      alertJobId({ ...base, message: 'boom', at: '2026-12-30T15:00:00.000Z' }),
    ).not.toBe(id);
  });
});

describe('raiseAlert', () => {
  beforeEach(() => mockAdd.mockClear());

  it('queues the error without addresses, with the request’s correlation id', () => {
    runWithCorrelationId('9b2e4f1a-3c5d-4e6f-8a7b-1c2d3e4f5a6b', () =>
      raiseAlert(
        'server_error',
        'auth-service',
        new Error('550 anna@example.se: mailbox unavailable'),
      ),
    );
    const [name, job, options] = mockAdd.mock.calls[0] as AddCall;
    expect(name).toBe('server_error');
    expect(job).toMatchObject({
      kind: 'server_error',
      service: 'auth-service',
      message: '550 <address>: mailbox unavailable',
      correlationId: '9b2e4f1a-3c5d-4e6f-8a7b-1c2d3e4f5a6b',
    });
    expect(options).toMatchObject({
      ...ALERT_JOB_OPTIONS,
      jobId: alertJobId(job),
    });
  });
});

describe('alertOnFinalFailure', () => {
  beforeEach(() => mockAdd.mockClear());
  const job = (attemptsMade: number, attempts?: number) =>
    ({
      name: 'sync.update',
      attemptsMade,
      opts: { attempts },
      data: {
        tenantId: 't1',
        resourceId: 'r1',
        correlationId: 'cid-2',
        email: 'x@example.se',
      },
    }) as unknown as Job;

  it('raises nothing for an attempt that will be retried', () => {
    alertOnFinalFailure(
      'integration-service',
      'sync-entity',
      job(2, 5),
      new Error('x'),
    );
    alertOnFinalFailure(
      'integration-service',
      'sync-entity',
      undefined,
      new Error('x'),
    );
    expect(mockAdd).not.toHaveBeenCalled();
  });

  it('raises job_failed after the last attempt with the job’s ids only', () => {
    alertOnFinalFailure(
      'integration-service',
      'sync-entity',
      job(5, 5),
      new Error('Shopify said no'),
    );
    alertOnFinalFailure(
      'chat-service',
      'chat-retention',
      job(1),
      new Error('timeout'),
    );
    expect(mockAdd).toHaveBeenCalledTimes(2);
    const alert = (mockAdd.mock.calls[0] as AddCall)[1];
    expect(alert).toMatchObject({
      kind: 'job_failed',
      queue: 'sync-entity',
      jobName: 'sync.update',
      tenantId: 't1',
      resourceId: 'r1',
      correlationId: 'cid-2',
    });
    expect(JSON.stringify(alert)).not.toContain('x@example.se');
  });
});
