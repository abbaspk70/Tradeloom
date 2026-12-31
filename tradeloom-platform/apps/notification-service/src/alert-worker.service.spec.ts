import type { ConfigService } from '@nestjs/config';
import type { AlertJob } from '@app/shared';
import { AlertWorkerService } from './alert-worker.service';
import type { SmtpSender } from './smtp-sender.service';
import { renderAlert } from './templates/alert';

const alert: AlertJob = {
  kind: 'job_failed',
  service: 'integration-service',
  message: 'Shopify said <no>',
  queue: 'sync-entity',
  jobName: 'sync.update',
  tenantId: 't1',
  correlationId: 'cid-1',
  at: '2026-12-30T14:05:09.000Z',
};

const worker = (address: string | undefined) => {
  const deliver = jest.fn().mockResolvedValue('id');
  const config = { get: () => address } as unknown as ConfigService;
  return {
    deliver,
    service: new AlertWorkerService(
      { deliver } as unknown as SmtpSender,
      config,
    ),
  };
};

describe('AlertWorkerService', () => {
  it('sends the alert to ALERT_EMAIL', async () => {
    const { deliver, service } = worker(' ops@example.test ');
    await service.handle(alert);
    expect(deliver).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'ops@example.test',
        fromName: 'Tradeloom alerts',
        subject: 'Tradeloom alert: failed job in integration-service',
      }),
    );
  });

  it('drops alerts when no address is set', async () => {
    const { deliver, service } = worker('');
    await service.handle(alert);
    expect(deliver).not.toHaveBeenCalled();
  });
});

describe('renderAlert', () => {
  it('names what failed, in Stockholm time, every value escaped in the HTML', () => {
    const email = renderAlert(alert);
    expect(email.text).toContain('Queue: sync-entity (job sync.update)');
    expect(email.text).toContain('Reference: cid-1');
    expect(email.text).toContain('Time: 2026-12-30 15:05:09 Stockholm');
    expect(email.text).not.toContain('Record id');
    expect(email.html).toContain('Shopify said &lt;no&gt;');
    expect(email.html).not.toContain('<no>');
  });

  it('names the screen and how it broke for a browser error', () => {
    const email = renderAlert({
      kind: 'browser_error',
      service: 'dashboard',
      message: 'Cannot read properties of undefined',
      path: '/chat/leads',
      browserKind: 'render',
      at: '2026-12-30T14:05:09.000Z',
    });
    expect(email.subject).toContain('browser error in dashboard');
    expect(email.text).toContain('Screen: /chat/leads (render)');
    expect(email.text).toContain('unverified');
    expect(email.text).not.toContain('Queue');
  });
});
