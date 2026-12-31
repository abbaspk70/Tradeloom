import { scrubClientErrorPath, scrubClientErrorText, type ClientErrorKind, type ClientErrorReport } from '@tradeloom/contracts';
import { ApiError } from '@/lib/api/client';

// Errors in the browser are reported (docs/design/dashboard-redesign.md → Gaps found in review,
// 4): the frame catches window errors, unhandled rejections and React's error boundary, and
// sends one short report per kind of error and page load. Nothing about the person or the
// request: the message and path are scrubbed (scrubClientErrorText), the gateway scrubs again.

/** Noise that is not our screen breaking: browser extensions, cross-origin scripts, the caller's own 4xx */
const IGNORED = [/ResizeObserver loop/i, /^Script error\.?$/i, /(chrome|moz|safari(-web)?)-extension:/i, /^AbortError/i];

/** Reports a page load sends at most */
export const REPORTS_PER_PAGE_LOAD = 5;

function messageOf(error: unknown): string {
  if (error instanceof Error) return `${error.name === 'Error' ? '' : `${error.name}: `}${error.message}`;
  return typeof error === 'string' ? error : 'Unknown error';
}

/** The report for an error, or null when it is noise or a request the API refused (4xx) */
export function clientErrorReport(kind: ClientErrorKind, error: unknown, pathname: string, source = ''): ClientErrorReport | null {
  if (error instanceof ApiError && error.status < 500) return null;
  const raw = messageOf(error);
  const stack = error instanceof Error ? (error.stack ?? '') : '';
  if (IGNORED.some((pattern) => pattern.test(raw) || pattern.test(source) || pattern.test(stack))) return null;
  const message = scrubClientErrorText(raw);
  if (!message) return null;
  return { kind, message, path: scrubClientErrorPath(pathname) };
}

/** One send per kind of error and path, and at most REPORTS_PER_PAGE_LOAD in all */
export function createErrorReporter(send: (report: ClientErrorReport) => void) {
  const sent = new Set<string>();
  return (report: ClientErrorReport | null): boolean => {
    if (!report) return false;
    const key = `${report.kind}|${report.path}|${report.message}`;
    if (sent.has(key) || sent.size >= REPORTS_PER_PAGE_LOAD) return false;
    sent.add(key);
    send(report);
    return true;
  };
}
