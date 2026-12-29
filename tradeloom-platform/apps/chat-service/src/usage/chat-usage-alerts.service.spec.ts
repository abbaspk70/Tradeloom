import type { EmailOutbox, PrismaService } from '@app/shared';
import { ChatUsageAlerts, alertLevel } from './chat-usage-alerts.service';

describe('alertLevel', () => {
  it('is 80 from four fifths of the allowance, 100 from all of it', () => {
    expect(alertLevel(799, 1000)).toBeNull();
    expect(alertLevel(800, 1000)).toBe(80);
    expect(alertLevel(999, 1000)).toBe(80);
    expect(alertLevel(1000, 1000)).toBe(100);
    expect(alertLevel(1200, 1000)).toBe(100);
  });
});

describe('ChatUsageAlerts', () => {
  const prisma = {
    chatUsage: { aggregate: jest.fn() },
    chatMonth: { upsert: jest.fn(), updateMany: jest.fn() },
    user: { findMany: jest.fn() },
  };
  const outbox = { queue: jest.fn() };
  const alerts = new ChatUsageAlerts(
    prisma as unknown as PrismaService,
    outbox as unknown as EmailOutbox,
  );
  const used = (messages: number) =>
    prisma.chatUsage.aggregate.mockResolvedValue({ _sum: { messages } });

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.chatMonth.updateMany.mockResolvedValue({ count: 1 });
    prisma.user.findMany.mockResolvedValue([
      { email: 'a@example.test' },
      { email: 'b@example.test' },
    ]);
  });

  it('does nothing below 80 %', async () => {
    used(799);
    await alerts.check('t1', 'Fix Shop', 1000);
    expect(prisma.chatMonth.updateMany).not.toHaveBeenCalled();
    expect(outbox.queue).not.toHaveBeenCalled();
  });

  it('claims the level for the month, then emails each active admin of the shop', async () => {
    used(800);
    await alerts.check('t1', 'Fix Shop', 1000);
    expect(prisma.chatMonth.updateMany).toHaveBeenCalledWith({
      where: {
        tenantId: 't1',
        month: expect.stringMatching(/^\d{4}-\d{2}$/) as unknown,
        OR: [
          { alertedPercent: { lt: 80 } },
          { alertedAllowance: { lt: 1000 } },
        ],
      },
      data: { alertedPercent: 80, alertedAllowance: 1000 },
    });
    expect(prisma.user.findMany).toHaveBeenCalledWith({
      where: { tenantId: 't1', role: 'TENANT_ADMIN', isActive: true },
      select: { email: true, language: true },
    });
    expect(outbox.queue).toHaveBeenCalledTimes(2);
    expect(outbox.queue).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: 't1',
        kind: 'chat_usage_alert',
        to: 'b@example.test',
        data: expect.objectContaining({
          shopName: 'Fix Shop',
          percent: 80,
          messages: 800,
          allowance: 1000,
        }) as unknown,
      }),
    );
  });

  it('sends nothing when the level was already sent this month (another answer claimed it)', async () => {
    used(1000);
    prisma.chatMonth.updateMany.mockResolvedValue({ count: 0 });
    await alerts.check('t1', 'Fix Shop', 1000);
    expect(prisma.chatMonth.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { alertedPercent: 100, alertedAllowance: 1000 },
      }),
    );
    expect(outbox.queue).not.toHaveBeenCalled();
  });

  it('never fails the answer: a failure is logged', async () => {
    used(900);
    outbox.queue.mockRejectedValue(new Error('redis down'));
    await expect(alerts.check('t1', 'Fix Shop', 1000)).resolves.toBeUndefined();
  });
});
