import type { EmailOutbox, PrismaService } from '@app/shared';
import { SignupReviewService } from './signup-review.service';

const reviewer = { reviewerId: 'admin1', reviewerTenantId: 'own' };

const shop = (approval: string, features = ['catalog', 'chat']) => ({
  id: 't2',
  name: 'Fix Shop',
  slug: 'fix-shop',
  domain: null,
  approval,
  reviewedAt: null,
  features,
  createdAt: new Date('2026-12-23T10:00:00Z'),
  users: [{ firstName: 'Sara', lastName: 'Berg', email: 'sara@example.test' }],
});

describe('SignupReviewService', () => {
  const prisma = {
    user: { findMany: jest.fn() },
    tenant: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      count: jest.fn(),
      updateMany: jest.fn(),
    },
    $transaction: jest.fn((queries: Promise<unknown>[]) =>
      Promise.all(queries),
    ),
  };
  const emails = { queue: jest.fn() };
  const service = new SignupReviewService(
    prisma as unknown as PrismaService,
    emails as unknown as EmailOutbox,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    emails.queue.mockResolvedValue(undefined);
  });

  describe('alertReviewers', () => {
    const owner = {
      firstName: 'Sara',
      lastName: 'Berg',
      email: 'sara@example.test',
    };

    it('emails every active super admin', async () => {
      prisma.user.findMany.mockResolvedValue([
        { email: 'a@example.test' },
        { email: 'b@example.test' },
      ]);
      await service.alertReviewers(
        { id: 't2', name: 'Fix Shop', features: ['chat'] },
        owner,
      );
      expect(prisma.user.findMany).toHaveBeenCalledWith({
        where: { role: 'SUPER_ADMIN', isActive: true },
        select: { email: true },
      });
      expect(emails.queue).toHaveBeenCalledTimes(2);
      expect(emails.queue).toHaveBeenCalledWith(
        expect.objectContaining({
          kind: 'signup_review_alert',
          to: 'a@example.test',
          tenantId: 't2',
          data: {
            shopName: 'Fix Shop',
            ownerName: 'Sara Berg',
            ownerEmail: 'sara@example.test',
            plan: 'Chat',
          },
        }),
      );
    });

    it('names a set no plan has by its features', async () => {
      prisma.user.findMany.mockResolvedValue([{ email: 'a@example.test' }]);
      await service.alertReviewers(
        { id: 't2', name: 'Fix Shop', features: ['chat', 'trade_in'] },
        owner,
      );
      expect(emails.queue).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ plan: 'chat, trade_in' }) as unknown,
        }),
      );
    });

    it('does not fail the signup when an email cannot be queued', async () => {
      prisma.user.findMany.mockResolvedValue([{ email: 'a@example.test' }]);
      emails.queue.mockRejectedValue(new Error('redis down'));
      await expect(
        service.alertReviewers(
          { id: 't2', name: 'Fix Shop', features: ['chat'] },
          owner,
        ),
      ).resolves.toBeUndefined();
    });
  });

  it('lists one page of signups by approval, newest first, with the owner', async () => {
    prisma.tenant.findMany.mockResolvedValue([shop('pending')]);
    prisma.tenant.count.mockResolvedValue(1);
    const page = await service.list({
      approval: 'pending',
      page: 1,
      limit: 50,
    });
    expect(prisma.tenant.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { approval: 'pending' },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: 0,
        take: 50,
      }),
    );
    expect(page.meta.total).toBe(1);
    expect(page.data[0]).toMatchObject({
      id: 't2',
      createdAt: '2026-12-23T10:00:00.000Z',
      owner: { email: 'sara@example.test' },
    });
  });

  describe('approve', () => {
    it('approves and emails the owner once', async () => {
      prisma.tenant.findUnique
        .mockResolvedValueOnce(shop('pending'))
        .mockResolvedValueOnce(shop('approved'));
      prisma.tenant.updateMany.mockResolvedValue({ count: 1 });
      const approved = await service.approve('t2', reviewer);
      expect(prisma.tenant.updateMany).toHaveBeenCalledWith({
        where: { id: 't2', approval: { not: 'approved' } },
        data: { approval: 'approved', reviewedAt: expect.any(Date) as unknown },
      });
      expect(approved.approval).toBe('approved');
      expect(emails.queue).toHaveBeenCalledWith(
        expect.objectContaining({
          kind: 'signup_approved',
          to: 'sara@example.test',
          data: { shopName: 'Fix Shop', firstName: 'Sara' },
        }),
      );
    });

    it('sends nothing when the shop was approved already', async () => {
      prisma.tenant.findUnique.mockResolvedValue(shop('approved'));
      prisma.tenant.updateMany.mockResolvedValue({ count: 0 });
      await service.approve('t2', reviewer);
      expect(emails.queue).not.toHaveBeenCalled();
    });

    it('refuses the reviewer’s own shop and an unknown one', async () => {
      await expect(service.approve('own', reviewer)).rejects.toMatchObject({
        status: 400,
      });
      prisma.tenant.findUnique.mockResolvedValue(null);
      await expect(service.approve('t9', reviewer)).rejects.toMatchObject({
        status: 404,
      });
      expect(prisma.tenant.updateMany).not.toHaveBeenCalled();
    });
  });

  describe('reject', () => {
    it('rejects a waiting signup without an email', async () => {
      prisma.tenant.findUnique
        .mockResolvedValueOnce(shop('pending'))
        .mockResolvedValueOnce(shop('rejected'));
      prisma.tenant.updateMany.mockResolvedValue({ count: 1 });
      const rejected = await service.reject('t2', reviewer);
      expect(prisma.tenant.updateMany).toHaveBeenCalledWith({
        where: { id: 't2', approval: 'pending' },
        data: { approval: 'rejected', reviewedAt: expect.any(Date) as unknown },
      });
      expect(rejected.approval).toBe('rejected');
      expect(emails.queue).not.toHaveBeenCalled();
    });

    it('refuses an approved shop (409)', async () => {
      prisma.tenant.findUnique.mockResolvedValue(shop('approved'));
      prisma.tenant.updateMany.mockResolvedValue({ count: 0 });
      await expect(service.reject('t2', reviewer)).rejects.toMatchObject({
        status: 409,
      });
    });
  });

  describe('setFeatures', () => {
    it('stores the shop’s whole new list, in any approval state', async () => {
      prisma.tenant.findUnique
        .mockResolvedValueOnce(shop('pending'))
        .mockResolvedValueOnce(shop('pending', ['chat']));
      prisma.tenant.updateMany.mockResolvedValue({ count: 1 });
      const updated = await service.setFeatures('t2', reviewer, {
        features: ['chat'],
      });
      expect(prisma.tenant.updateMany).toHaveBeenCalledWith({
        where: { id: 't2' },
        data: { features: ['chat'] },
      });
      expect(updated.features).toEqual(['chat']);
    });

    it('refuses the reviewer’s own shop (400) and an unknown one (404)', async () => {
      await expect(
        service.setFeatures('own', reviewer, { features: [] }),
      ).rejects.toMatchObject({ status: 400 });
      prisma.tenant.findUnique.mockResolvedValue(null);
      await expect(
        service.setFeatures('t9', reviewer, { features: [] }),
      ).rejects.toMatchObject({ status: 404 });
      expect(prisma.tenant.updateMany).not.toHaveBeenCalled();
    });
  });
});
