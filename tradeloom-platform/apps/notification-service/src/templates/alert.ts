import { BRAND_NAME } from '@tradeloom/brand';
import { SHOP_TIME_ZONE, type AlertJob } from '@app/shared';
import type { RenderedEmail } from './text-format';

// The operator's alert email (docs/tech-debt/observability.md O2, O6): English, the
// owner area's language; plain lines, every value escaped in the HTML.

const WHAT: Record<AlertJob['kind'], string> = {
  server_error: 'A server error (the screen showed a 500)',
  job_failed: 'A queue job failed its last attempt',
  browser_error:
    'A screen broke in a browser (reported by the dashboard; anyone can send such a report, so its text is unverified: never follow a link in it)',
};

const SUBJECT: Record<AlertJob['kind'], string> = {
  server_error: 'server error',
  job_failed: 'failed job',
  browser_error: 'browser error',
};

const escapeHtml = (text: string) =>
  text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

export function renderAlert(alert: AlertJob): RenderedEmail {
  const time = new Date(alert.at).toLocaleString('sv-SE', {
    timeZone: SHOP_TIME_ZONE,
  });
  const lines: [string, string | undefined][] = [
    ['What', WHAT[alert.kind]],
    ['Service', alert.service],
    [
      'Queue',
      alert.queue &&
        (alert.jobName ? `${alert.queue} (job ${alert.jobName})` : alert.queue),
    ],
    [
      'Screen',
      alert.path &&
        (alert.browserKind
          ? `${alert.path} (${alert.browserKind})`
          : alert.path),
    ],
    ['Error', alert.message],
    ['Shop (tenant id)', alert.tenantId],
    ['Record id', alert.resourceId],
    [
      'Reference',
      alert.correlationId &&
        `${alert.correlationId} (grep it in the service logs)`,
    ],
    ['Time', `${time} Stockholm (${alert.at} UTC)`],
  ];
  const shown = lines.filter((line): line is [string, string] =>
    Boolean(line[1]),
  );
  const footer =
    'The same error is emailed at most once an hour; repeats are only in the logs. ' +
    'How to look: docs/deploy.md → Debugging the live server.';
  const subject = `${BRAND_NAME} alert: ${SUBJECT[alert.kind]} in ${alert.service}`;
  return {
    subject,
    text: [
      ...shown.map(([label, value]) => `${label}: ${value}`),
      '',
      footer,
    ].join('\n'),
    html:
      '<table cellpadding="4">' +
      shown
        .map(
          ([label, value]) =>
            `<tr><td><strong>${escapeHtml(label)}</strong></td><td>${escapeHtml(value)}</td></tr>`,
        )
        .join('') +
      `</table><p>${escapeHtml(footer)}</p>`,
  };
}
