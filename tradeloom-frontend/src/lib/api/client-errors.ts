import type { ClientErrorReport } from '@tradeloom/contracts';
import { API_URL } from './client';

// A screen's error, reported by the frame (src/lib/error-report.ts). Plain fetch, not fetchApi:
// no sign-in needed, and a failing report must never report itself or refresh a token.
export const clientErrorApi = {
  report: (report: ClientErrorReport): void => {
    fetch(`${API_URL}/client-errors`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(report),
      keepalive: true,
    }).catch(() => {});
  },
};
