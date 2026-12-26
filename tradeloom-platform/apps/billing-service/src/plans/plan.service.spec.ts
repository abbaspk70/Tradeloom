import type { PrismaService } from '@app/shared';
import { PlanService } from './plan.service';
import type { StripeCatalogService } from '../stripe/stripe-catalog.service';

const planRow = (key: string, shops = 0) => ({
  key,
  name: key === 'chat' ? 'Chat' : 'Tradeloom',
  features: key === 'chat' ? ['chat'] : ['chat', 'catalog'],
  monthlyMessages: 1000,
  offered: true,
  position: 0,
  createdAt: new Date(),
  updatedAt: new Date(),
  prices: [
    { currency: 'SEK', interval: 'month', amount: 49500 },
    { currency: 'SEK', interval: 'year', amount: 495000 },
  ],
  _count: { subscriptions: shops },
});

describe('PlanService', () => {
  const tx = {
    plan: { update: jest.fn() },
    tenant: { updateMany: jest.fn() },
    planPrice: { updateMany: jest.fn(), create: jest.fn() },
  };
  const prisma = {
    plan: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      count: jest.fn(),
      aggregate: jest.fn(),
    },
    $transaction: jest.fn((arg: unknown) =>
      typeof arg === 'function'
        ? (arg as (client: typeof tx) => Promise<unknown>)(tx)
        : Promise.all(arg as Promise<unknown>[]),
    ),
  };
  const catalog = { renameProduct: jest.fn() };
  const service = new PlanService(
    prisma as unknown as PrismaService,
    catalog as unknown as StripeCatalogService,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.plan.findUnique.mockResolvedValue(planRow('chat', 2));
    tx.tenant.updateMany.mockResolvedValue({ count: 2 });
  });

  it('offers only offered plans to the signup page, with current prices, highest position first', async () => {
    prisma.plan.findMany.mockResolvedValue([planRow('chat')]);
    const plans = await service.listOffered();
    expect(prisma.plan.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { offered: true },
        orderBy: [{ position: 'desc' }, { key: 'asc' }],
      }),
    );
    expect(plans).toEqual([
      {
        key: 'chat',
        name: 'Chat',
        features: ['chat'],
        monthlyMessages: 1000,
        prices: planRow('chat').prices,
      },
    ]);
  });

  it('gives every shop on a plan its new features and messages in the same transaction', async () => {
    const dto = {
      name: 'Chat',
      features: ['chat', 'catalog'] as ('chat' | 'catalog')[],
      monthlyMessages: 1500,
      offered: true,
    };
    await service.update('chat', dto);
    expect(tx.plan.update).toHaveBeenCalledWith({
      where: { key: 'chat' },
      data: dto,
    });
    expect(tx.tenant.updateMany).toHaveBeenCalledWith({
      where: {
        subscription: {
          planKey: 'chat',
          state: { in: ['pending', 'active', 'past_due', 'free'] },
        },
      },
      data: { features: ['chat', 'catalog'], chatMessages: 1500 },
    });
    // A shop in a trial gets the features and keeps the trial's messages
    expect(tx.tenant.updateMany).toHaveBeenCalledWith({
      where: { subscription: { planKey: 'chat', state: 'trialing' } },
      data: { features: ['chat', 'catalog'] },
    });
  });

  it('is a 404 for an unknown plan', async () => {
    prisma.plan.findUnique.mockResolvedValue(null);
    await expect(
      service.update('nope', {
        name: 'x',
        features: [],
        monthlyMessages: 0,
        offered: false,
      }),
    ).rejects.toMatchObject({ status: 404 });
    expect(tx.plan.update).not.toHaveBeenCalled();
  });

  it('makes a new current price for a changed amount and keeps the old row', async () => {
    await service.setPrices('chat', {
      prices: [
        { currency: 'SEK', interval: 'month', amount: 59500 },
        // Unchanged: nothing happens to it
        { currency: 'SEK', interval: 'year', amount: 495000 },
      ],
    });
    expect(tx.planPrice.updateMany).toHaveBeenCalledTimes(1);
    expect(tx.planPrice.updateMany).toHaveBeenCalledWith({
      where: {
        planKey: 'chat',
        currency: 'SEK',
        interval: 'month',
        current: true,
      },
      data: { current: false },
    });
    expect(tx.planPrice.create).toHaveBeenCalledWith({
      data: {
        planKey: 'chat',
        currency: 'SEK',
        interval: 'month',
        amount: 59500,
        current: true,
      },
    });
  });

  it('asks nothing of the database when no amount changed', async () => {
    await service.setPrices('chat', {
      prices: [{ currency: 'SEK', interval: 'month', amount: 49500 }],
    });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('refuses to delete a plan a shop has (409), deletes an unused one', async () => {
    await expect(service.delete('chat')).rejects.toMatchObject({
      status: 409,
    });
    expect(prisma.plan.delete).not.toHaveBeenCalled();
    prisma.plan.findUnique.mockResolvedValue(planRow('old', 0));
    await expect(service.delete('old')).resolves.toEqual({ success: true });
    expect(prisma.plan.delete).toHaveBeenCalledWith({ where: { key: 'old' } });
  });

  it('puts a new plan last in the order', async () => {
    prisma.plan.aggregate.mockResolvedValue({ _min: { position: 0 } });
    prisma.plan.findUnique.mockResolvedValue(planRow('new_plan'));
    await service.create({
      key: 'new_plan',
      name: 'New',
      features: ['chat'],
      monthlyMessages: 500,
      offered: false,
      prices: [{ currency: 'EUR', interval: 'month', amount: 2900 }],
    });
    expect(prisma.plan.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        key: 'new_plan',
        position: -1,
        prices: {
          create: [{ currency: 'EUR', interval: 'month', amount: 2900 }],
        },
      }) as unknown,
    });
  });

  it('writes positions highest first, and refuses an unknown key', async () => {
    prisma.plan.count.mockResolvedValue(2);
    prisma.plan.findMany.mockResolvedValue([]);
    await service.reorder({ keys: ['tradeloom', 'chat'] });
    expect(prisma.plan.update).toHaveBeenCalledWith({
      where: { key: 'tradeloom' },
      data: { position: 1 },
    });
    expect(prisma.plan.update).toHaveBeenCalledWith({
      where: { key: 'chat' },
      data: { position: 0 },
    });
    prisma.plan.count.mockResolvedValue(1);
    await expect(
      service.reorder({ keys: ['chat', 'nope'] }),
    ).rejects.toMatchObject({ status: 404 });
  });
});
