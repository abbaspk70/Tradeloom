import { ConflictException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { EmailJob, PrismaService } from '@app/shared';
import { withoutAddresses } from '@app/shared';
import { EmailLogService } from './email-log.service';

describe('EmailLogService', () => {
  const prisma = {
    emailMessage: {
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    },
  };
  const log = new EmailLogService(prisma as unknown as PrismaService);
  const job: EmailJob = {
    tenantId: 't1',
    kind: 'trade_in_request_alert',
    data: { number: 1001, devices: [], offerTotal: 0, payoutMethod: 'swish' },
    ref: { resourceType: 'trade_in_request', resourceId: 'r1' },
  };
  const once = { ...job, onceKey: 'trade_in_request:r1:alert' };
  beforeEach(() => jest.resetAllMocks());

  describe('start', () => {
    it('logs a new email under its job', async () => {
      prisma.emailMessage.findUnique.mockResolvedValue(null);
      prisma.emailMessage.create.mockResolvedValue({ id: 'm1' });
      await expect(log.start('j1', job)).resolves.toBe('m1');
      expect(prisma.emailMessage.create).toHaveBeenCalledWith({
        data: {
          tenantId: 't1',
          kind: 'trade_in_request_alert',
          refType: 'trade_in_request',
          refId: 'r1',
          onceKey: null,
          jobId: 'j1',
        },
        select: { id: true },
      });
    });

    it('reuses the row on a retry of the same job', async () => {
      prisma.emailMessage.findUnique.mockResolvedValueOnce({ id: 'm1' });
      await expect(log.start('j1', once)).resolves.toBe('m1');
      expect(prisma.emailMessage.create).not.toHaveBeenCalled();
    });

    it('skips a once-only email already sent or held by another job', async () => {
      for (const status of ['sent', 'queued']) {
        prisma.emailMessage.findUnique
          .mockResolvedValueOnce(null)
          .mockResolvedValueOnce({ id: 'm0', status });
        await expect(log.start('j2', once)).resolves.toBeNull();
      }
      expect(prisma.emailMessage.findUnique).toHaveBeenCalledWith({
        where: { tenantId_onceKey: { tenantId: 't1', onceKey: once.onceKey } },
        select: { id: true, status: true },
      });
      expect(prisma.emailMessage.create).not.toHaveBeenCalled();
    });

    it('lets a new job take the key of one that failed for good', async () => {
      prisma.emailMessage.findUnique
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({ id: 'm0', status: 'failed' });
      prisma.emailMessage.updateMany.mockResolvedValue({ count: 1 });
      await expect(log.start('j2', once)).resolves.toBe('m0');
      expect(prisma.emailMessage.updateMany).toHaveBeenCalledWith({
        where: { id: 'm0', tenantId: 't1', status: 'failed' },
        data: { jobId: 'j2', status: 'queued', error: null },
      });
    });

    it('skips when another job took the key at the same moment', async () => {
      prisma.emailMessage.findUnique.mockResolvedValue(null);
      prisma.emailMessage.create.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('unique', {
          code: 'P2002',
          clientVersion: 'x',
        }),
      );
      await expect(log.start('j3', once)).resolves.toBeNull();
    });
  });

  it('marks failed only on the last attempt, without addresses in the error', async () => {
    await log.failed('m1', 'Recipient <anna@example.com> rejected', false);
    expect(prisma.emailMessage.update).toHaveBeenLastCalledWith({
      where: { id: 'm1' },
      data: { error: 'Recipient <<address>> rejected' },
    });
    await log.failed('m1', 'timeout', true);
    expect(prisma.emailMessage.update).toHaveBeenLastCalledWith({
      where: { id: 'm1' },
      data: { error: 'timeout', status: 'failed' },
    });
  });

  it('lists a record’s emails within the tenant', async () => {
    prisma.emailMessage.findMany.mockResolvedValue([]);
    await log.list('t1', 'trade_in_request', 'r1');
    expect(prisma.emailMessage.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { tenantId: 't1', refType: 'trade_in_request', refId: 'r1' },
      }),
    );
  });

  describe('failedJobId', () => {
    it('finds the email only in the caller’s tenant', async () => {
      prisma.emailMessage.findFirst.mockResolvedValue(null);
      await expect(log.failedJobId('t2', 'm1')).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(prisma.emailMessage.findFirst).toHaveBeenCalledWith({
        where: { id: 'm1', tenantId: 't2' },
        select: { status: true, jobId: true },
      });
    });

    it('refuses an email that did not fail', async () => {
      prisma.emailMessage.findFirst.mockResolvedValue({
        status: 'sent',
        jobId: 'j1',
      });
      await expect(log.failedJobId('t1', 'm1')).rejects.toBeInstanceOf(
        ConflictException,
      );
    });
  });

  it('removes addresses from any text', () => {
    expect(withoutAddresses('550 a.b+c@d.se, x@y.com: no')).toBe(
      '550 <address>, <address>: no',
    );
  });
});
