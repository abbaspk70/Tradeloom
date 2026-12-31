import type { BillingEvents, EmailOutbox, PrismaService } from '@app/shared';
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
  subscription: {
    planKey: 'chat',
    state: 'pending',
    plan: { name: 'Chat' },
    dealMessages: null,
    dealFeatures: [],
    dealNote: null,
    tenant: { ownPlanPrices: [] },
  },
});

describe('SignupReviewService', () => {
  const prisma = {
    user: { findMany: jest.fn(), findFirst: jest.fn() },
    billingSettings: { findUnique: jest.fn() },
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
  const billing = { publish: jest.fn() };
  const service = new SignupReviewService(
    prisma as unknown as PrismaService,
    emails as unknown as EmailOutbox,
    billing as unknown as BillingEvents,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    emails.queue.mockResolvedValue(undefined);
    billing.publish.mockResolvedValue(undefined);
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
        { id: 't2', name: 'Fix Shop' },
        'Chat',
        owner,
        false,
      );
      expect(prisma.user.findMany).toHaveBeenCalledWith({
        where: { role: 'SUPER_ADMIN', isActive: true },
        select: { email: true, language: true },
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

    it('says so when the shop opens on its own (signups not approved by hand)', async () => {
      prisma.user.findMany.mockResolvedValue([{ email: 'a@example.test' }]);
      await service.alertReviewers(
        { id: 't2', name: 'Fix Shop' },
        'Chat',
        owner,
        true,
      );
      expect(emails.queue).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ opensOnConfirm: true }) as unknown,
        }),
      );
    });

    it('does not fail the signup when an email cannot be queued', async () => {
      prisma.user.findMany.mockResolvedValue([{ email: 'a@example.test' }]);
      emails.queue.mockRejectedValue(new Error('redis down'));
      await expect(
        service.alertReviewers(
          { id: 't2', name: 'Fix Shop' },
          'Chat',
          owner,
          false,
        ),
      ).resolves.toBeUndefined();
    });
  });

  describe('approval on a confirmed email', () => {
    it('reads billing-service’s setting; by hand without a row', async () => {
      prisma.billingSettings.findUnique.mockResolvedValueOnce(null);
      expect(await service.approvesByHand()).toBe(true);
      prisma.billingSettings.findUnique.mockResolvedValueOnce({
        approveSignupsByHand: false,
      });
      expect(await service.approvesByHand()).toBe(false);
    });

    it('opens only a waiting shop, and only when signups are not approved by hand', async () => {
      prisma.billingSettings.findUnique.mockResolvedValue({
        approveSignupsByHand: true,
      });
      expect(await service.approveOnConfirmedEmail('t2')).toBe(false);
      expect(prisma.tenant.updateMany).not.toHaveBeenCalled();

      prisma.billingSettings.findUnique.mockResolvedValue({
        approveSignupsByHand: false,
      });
      prisma.tenant.updateMany.mockResolvedValue({ count: 1 });
      expect(await service.approveOnConfirmedEmail('t2')).toBe(true);
      expect(prisma.tenant.updateMany).toHaveBeenCalledWith({
        where: { id: 't2', approval: 'pending', isActive: true },
        data: { approval: 'approved', reviewedAt: expect.any(Date) as unknown },
      });
      expect(billing.publish).toHaveBeenCalledWith({
        kind: 'tenant_approved',
        tenantId: 't2',
      });
      // Approved (no email: the confirm page says it), so no review email either
      expect(emails.queue).not.toHaveBeenCalled();
    });

    it('leaves an approved or rejected shop, and survives a lost billing event', async () => {
      prisma.billingSettings.findUnique.mockResolvedValue({
        approveSignupsByHand: false,
      });
      prisma.tenant.updateMany.mockResolvedValue({ count: 0 });
      expect(await service.approveOnConfirmedEmail('t2')).toBe(false);
      expect(billing.publish).not.toHaveBeenCalled();

      prisma.tenant.updateMany.mockResolvedValue({ count: 1 });
      billing.publish.mockRejectedValue(new Error('redis down'));
      expect(await service.approveOnConfirmedEmail('t2')).toBe(true);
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
        where: { approval: 'pending', demoUntil: null },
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
      // The plan asked for, from billing-service's subscription
      plan: { key: 'chat', name: 'Chat', state: 'pending' },
    });
    expect(page.data[0]).not.toHaveProperty('subscription');
  });

  describe('approve', () => {
    it('approves and emails the owner once', async () => {
      prisma.tenant.findUnique
        .mockResolvedValueOnce(shop('pending'))
        .mockResolvedValueOnce(shop('approved'));
      prisma.tenant.updateMany.mockResolvedValue({ count: 1 });
      // The owner chose English: the email follows
      prisma.user.findFirst.mockResolvedValue({ language: 'en' });
      const approved = await service.approve('t2', reviewer);
      expect(prisma.tenant.updateMany).toHaveBeenCalledWith({
        where: { id: 't2', approval: { not: 'approved' } },
        data: { approval: 'approved', reviewedAt: expect.any(Date) as unknown },
      });
      expect(approved.approval).toBe('approved');
      // billing-service starts the shop's plan
      expect(billing.publish).toHaveBeenCalledWith({
        kind: 'tenant_approved',
        tenantId: 't2',
      });
      expect(emails.queue).toHaveBeenCalledWith(
        expect.objectContaining({
          kind: 'signup_approved',
          to: 'sara@example.test',
          language: 'en',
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
});
