import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api/client';
import { clientErrorReport, createErrorReporter, REPORTS_PER_PAGE_LOAD } from './error-report';

describe('clientErrorReport', () => {
  it('a scrubbed message and path, never the query', () => {
    expect(clientErrorReport('error', new TypeError('Cannot read x of anna@example.se'), '/chat/leads')).toEqual({
      kind: 'error',
      message: 'TypeError: Cannot read x of <address>',
      path: '/chat/leads',
    });
    expect(clientErrorReport('rejection', 'boom', '/content-drafts/chat/3f2b8c1e-1d2a-4b3c-9d8e-7f6a5b4c3d2e')?.path).toBe('/content-drafts/chat/:id');
  });

  it('leaves out noise and the API’s refusals, keeps its server errors', () => {
    expect(clientErrorReport('error', new Error('ResizeObserver loop completed with undelivered notifications.'), '/x')).toBeNull();
    expect(clientErrorReport('error', 'Script error.', '/x')).toBeNull();
    expect(clientErrorReport('error', new Error('boom'), '/x', 'chrome-extension://abc/content.js')).toBeNull();
    expect(clientErrorReport('rejection', new ApiError(409, 'Taken'), '/x')).toBeNull();
    expect(clientErrorReport('rejection', new ApiError(500, 'Server error'), '/x')).not.toBeNull();
  });
});

describe('createErrorReporter', () => {
  it('sends each kind of error once, and at most a few per page load', () => {
    const send = vi.fn();
    const report = createErrorReporter(send);
    const one = { kind: 'error' as const, message: 'boom', path: '/x' };
    expect(report(one)).toBe(true);
    expect(report(one)).toBe(false);
    for (let i = 0; i < 10; i++) report({ ...one, message: `boom ${i}` });
    expect(send).toHaveBeenCalledTimes(REPORTS_PER_PAGE_LOAD);
  });
});
