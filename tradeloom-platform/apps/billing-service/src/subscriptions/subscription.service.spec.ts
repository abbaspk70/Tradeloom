import type { PrismaService } from '@app/shared';
import { SubscriptionService } from './subscription.service';

const plans = {
  chat: {
    key: 'chat',
    name: 'Chat',
    features: ['chat'],
    monthlyMessages: 1000,
  },
  tradeloom: {
    key: 'tradeloom',
    name: 'Tradeloom',
    features: ['chat', 'catalog', 'store_sync', 'trade_in'],
    monthlyMessages: 5000,
  },
};
const reviewer = { reviewerId: 'op', reviewerTenantId: 'own' };

describe('SubscriptionService', () => {
  const tx = {
    subscription: { update: jest.fn() },
    tenant: { update: jest.fn() },
  };
  const prisma = {
    plan: {
      findUnique: jest.fn(),
      findUniqueOrThrow: jest.fn(),
      findMany: jest.fn(),
    },
    subscription: { findUnique: jest.fn(), upsert: jest.fn() },
    tenant: { findUnique: jest.fn(), findUniqueOrThrow: jest.fn() },
    $transaction: jest.fn((fn: (client: typeof tx) => Promise<unknown>) =>
      fn(tx),
    ),
  };
  const service = new SubscriptionService(prisma as unknown as PrismaService);
  const byKey = ({ where }: { where: { key: string } }) =>
    Promise.resolve(plans[where.key as keyof typeof plans] ?? null);

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.plan.findUnique.mockImplementation(byKey);
    prisma.plan.findUniqueOrThrow.mockImplementation(byKey);
    prisma.plan.findMany.mockResolvedValue(Object.values(plans));
    prisma.subscription.upsert.mockImplementation(
      ({ create }: { create: object }) => Promise.resolve(create),
    );
    tx.subscription.update.mockImplementation(({ data }: { data: object }) =>
      Promise.resolve({ tenantId: 't1', state: 'free', ...data }),
    );
  });

  describe('signedUp', () => {
    it('makes the pending subscription on the plan asked for', async () => {
      prisma.subscription.findUnique.mockResolvedValue(null);
      prisma.tenant.findUniqueOrThrow.mockResolvedValue({
        approval: 'pending',
        features: ['chat'],
      });
      await service.signedUp('t1', 'chat');
      expect(prisma.subscription.upsert).toHaveBeenCalledWith({
        where: { tenantId: 't1' },
        create: { tenantId: 't1', planKey: 'chat', state: 'pending' },
        update: {},
      });
    });

    it('leaves an existing subscription alone (the same event twice)', async () => {
      prisma.subscription.findUnique.mockResolvedValue({
        tenantId: 't1',
        planKey: 'chat',
        state: 'free',
      });
      await service.signedUp('t1', 'tradeloom');
      expect(prisma.subscription.upsert).not.toHaveBeenCalled();
    });
  });

  describe('approved', () => {
    it('makes a pending shop free on its plan, with its features and allowance', async () => {
      prisma.subscription.findUnique.mockResolvedValue({
        tenantId: 't1',
        planKey: 'chat',
        state: 'pending',
      });
      await service.approved('t1');
      expect(tx.subscription.update).toHaveBeenCalledWith({
        where: { tenantId: 't1' },
        data: { state: 'free' },
      });
      expect(tx.tenant.update).toHaveBeenCalledWith({
        where: { id: 't1' },
        data: { features: ['chat'], chatMessages: 1000 },
      });
    });

    it('does nothing for a subscription already started (approved twice)', async () => {
      prisma.subscription.findUnique.mockResolvedValue({
        tenantId: 't1',
        planKey: 'chat',
        state: 'free',
      });
      await service.approved('t1');
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('makes a lost signup’s subscription from the plan the shop’s features are', async () => {
      prisma.subscription.findUnique.mockResolvedValue(null);
      prisma.tenant.findUniqueOrThrow.mockResolvedValue({
        approval: 'approved',
        features: ['chat'],
      });
      await service.approved('t1');
      expect(prisma.subscription.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          create: { tenantId: 't1', planKey: 'chat', state: 'free' },
        }),
      );
    });
  });

  describe('setPlan', () => {
    beforeEach(() => {
      prisma.tenant.findUnique.mockResolvedValue({ id: 't1' });
      prisma.subscription.findUnique.mockResolvedValue({
        tenantId: 't1',
        planKey: 'tradeloom',
        state: 'free',
      });
    });

    it('moves the shop to the plan and gives it the plan’s features and allowance', async () => {
      const plan = await service.setPlan('t1', reviewer, { plan: 'chat' });
      expect(tx.subscription.update).toHaveBeenCalledWith({
        where: { tenantId: 't1' },
        data: { planKey: 'chat' },
      });
      expect(tx.tenant.update).toHaveBeenCalledWith({
        where: { id: 't1' },
        data: { features: ['chat'], chatMessages: 1000 },
      });
      expect(plan).toEqual({ key: 'chat', name: 'Chat', state: 'free' });
    });

    it('changes only the plan of an ended shop (it holds no features)', async () => {
      tx.subscription.update.mockResolvedValue({
        tenantId: 't1',
        planKey: 'chat',
        state: 'ended',
      });
      await service.setPlan('t1', reviewer, { plan: 'chat' });
      expect(tx.tenant.update).not.toHaveBeenCalled();
    });

    it("refuses the operator's own shop (400), an unknown shop (404) and plan (400)", async () => {
      await expect(
        service.setPlan('own', reviewer, { plan: 'chat' }),
      ).rejects.toMatchObject({ status: 400 });
      await expect(
        service.setPlan('t1', reviewer, { plan: 'nope' }),
      ).rejects.toMatchObject({ status: 400 });
      prisma.tenant.findUnique.mockResolvedValue(null);
      await expect(
        service.setPlan('t9', reviewer, { plan: 'chat' }),
      ).rejects.toMatchObject({ status: 404 });
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });
  });
});
