import type { ConfigService } from '@nestjs/config';
import { UnrecoverableError, type Job } from 'bullmq';
import type { EmailJob } from '@app/shared';
import type { EmailLogService } from './email-log.service';
import type { EmailTemplateService } from './email-template.service';
import { EmailWorkerService } from './email-worker.service';
import type { Shop, ShopService } from './shop.service';
import type { SmtpSender } from './smtp-sender.service';
import { DEFAULT_TEXTS } from './templates/render-email';

jest.mock('bullmq', () => {
  const actual = jest.requireActual<typeof import('bullmq')>('bullmq');
  return {
    ...actual,
    Queue: jest.fn().mockImplementation(() => ({ close: jest.fn() })),
    Worker: jest.fn(),
  };
});

describe('EmailWorkerService', () => {
  const log = { start: jest.fn(), sent: jest.fn(), failed: jest.fn() };
  const shops = {
    load: jest.fn(),
    locale: jest.fn(),
    operatorContacts: jest.fn(),
  };
  const templates = { textFor: jest.fn() };
  const sender = { deliver: jest.fn() };
  const config = { getOrThrow: () => 'https://app.example/' };
  const worker = new EmailWorkerService(
    log as unknown as EmailLogService,
    shops as unknown as ShopService,
    templates as unknown as EmailTemplateService,
    sender as unknown as SmtpSender,
    config as unknown as ConfigService,
  );
  const shop: Shop = {
    name: 'PhoneNeed',
    email: 'support@example.com',
    website: null,
    phone: null,
    locale: 'sv-SE',
    currency: 'SEK',
    address: null,
  };
  const request = {
    number: 1001,
    devices: [],
    offerTotal: 0,
    payoutMethod: 'swish' as const,
  };
  const ref = { resourceType: 'trade_in_request', resourceId: 'r1' };
  const jobOf = (data: EmailJob, attemptsMade = 0) =>
    ({
      id: 'j1',
      data,
      attemptsMade,
      opts: { attempts: 5 },
    }) as unknown as Job<EmailJob>;
  const toCustomer: EmailJob = {
    tenantId: 't1',
    kind: 'trade_in_request_received',
    to: 'anna@example.com',
    data: { ...request, customerName: 'Anna' },
    ref,
  };
  const toShop: EmailJob = {
    tenantId: 't1',
    kind: 'trade_in_request_alert',
    data: request,
    ref,
  };

  beforeEach(() => {
    jest.resetAllMocks();
    shops.operatorContacts.mockResolvedValue({ website: null, email: null });
    log.start.mockResolvedValue('m1');
    shops.load.mockResolvedValue(shop);
    sender.deliver.mockResolvedValue('<provider-id>');
    templates.textFor.mockImplementation(
      (_tenantId: string, kind: keyof typeof DEFAULT_TEXTS) =>
        Promise.resolve(DEFAULT_TEXTS[kind]),
    );
  });

  it('sends the tenant’s own text when it saved one', async () => {
    templates.textFor.mockResolvedValue({
      subject: 'Tack, {first_name}! (#{number})',
      body: 'Vi hör av oss.',
    });
    await worker.process(jobOf(toCustomer));
    expect(templates.textFor).toHaveBeenCalledWith(
      't1',
      'trade_in_request_received',
    );
    expect(sender.deliver).toHaveBeenCalledWith(
      expect.objectContaining({ subject: 'Tack, Anna! (#1001)' }),
    );
  });

  it('sends a customer’s email to the job’s address, replies going to the shop', async () => {
    await worker.process(jobOf(toCustomer));
    expect(sender.deliver).toHaveBeenCalledWith(
      expect.objectContaining({
        fromName: 'PhoneNeed',
        to: 'anna@example.com',
        replyTo: 'support@example.com',
        subject: 'Vi har tagit emot din förfrågan #1001',
      }),
    );
    expect(log.sent).toHaveBeenCalledWith('m1', '<provider-id>');
  });

  it('sends the shop’s email to the business profile’s address', async () => {
    await worker.process(jobOf(toShop));
    expect(sender.deliver).toHaveBeenCalledWith(
      expect.objectContaining({ to: 'support@example.com' }),
    );
  });

  it('sends nothing when the log says the email must not go (once only)', async () => {
    log.start.mockResolvedValue(null);
    await worker.process(jobOf(toShop));
    expect(sender.deliver).not.toHaveBeenCalled();
  });

  it('fails for good when the shop has no address, without retries', async () => {
    shops.load.mockResolvedValue({ ...shop, email: null });
    await expect(worker.process(jobOf(toShop))).rejects.toBeInstanceOf(
      UnrecoverableError,
    );
    expect(log.failed).toHaveBeenCalledWith(
      'm1',
      'The business profile has no e-mail address',
      true,
    );
  });

  it('keeps an attempt open for retry until the last one', async () => {
    sender.deliver.mockRejectedValue(new Error('connection refused'));
    await expect(worker.process(jobOf(toCustomer, 0))).rejects.toThrow(
      'connection refused',
    );
    expect(log.failed).toHaveBeenLastCalledWith(
      'm1',
      'connection refused',
      false,
    );
    await expect(worker.process(jobOf(toCustomer, 4))).rejects.toThrow(
      'connection refused',
    );
    expect(log.failed).toHaveBeenLastCalledWith(
      'm1',
      'connection refused',
      true,
    );
  });

  it('sends Tradeloom’s own email as Tradeloom, without the shop or its texts', async () => {
    await worker.process(
      jobOf({
        tenantId: 't1',
        kind: 'password_reset',
        to: 'owner@example.com',
        data: { email: 'owner@example.com', token: 'tok' },
        ref: { resourceType: 'user', resourceId: 'u1' },
        language: 'en',
      }),
    );
    expect(shops.load).not.toHaveBeenCalled();
    expect(shops.locale).not.toHaveBeenCalled();
    expect(templates.textFor).not.toHaveBeenCalled();
    expect(sender.deliver).toHaveBeenCalledWith(
      expect.objectContaining({
        fromName: 'Tradeloom',
        to: 'owner@example.com',
        replyTo: undefined,
        subject: 'Reset your Tradeloom password',
      }),
    );
  });

  it('ends Tradeloom’s own email with its website and support address, replies to that address', async () => {
    shops.operatorContacts.mockResolvedValueOnce({
      website: 'https://example.test/',
      email: 'help@example.test',
    });
    await worker.process(
      jobOf({
        tenantId: 't1',
        kind: 'password_reset',
        to: 'owner@example.com',
        data: { email: 'owner@example.com', token: 'tok' },
        ref: { resourceType: 'user', resourceId: 'u1' },
        language: 'en',
      }),
    );
    // A reply reaches the support address, not the sender that takes no mail
    expect(sender.deliver).toHaveBeenCalledWith(
      expect.objectContaining({
        replyTo: 'help@example.test',
        text: expect.stringContaining(
          'Tradeloom · example.test · help@example.test',
        ) as unknown,
      }),
    );
  });

  it('sends Tradeloom’s own email in the shop’s language when the person chose none', async () => {
    shops.locale.mockResolvedValue('sv-SE');
    await worker.process(
      jobOf({
        tenantId: 't1',
        kind: 'password_reset',
        to: 'owner@example.com',
        data: { email: 'owner@example.com', token: 'tok' },
        ref: { resourceType: 'user', resourceId: 'u1' },
      }),
    );
    expect(shops.locale).toHaveBeenCalledWith('t1');
    expect(sender.deliver).toHaveBeenCalledWith(
      expect.objectContaining({
        fromName: 'Tradeloom',
        subject: 'Återställ ditt lösenord till Tradeloom',
      }),
    );
  });
});
