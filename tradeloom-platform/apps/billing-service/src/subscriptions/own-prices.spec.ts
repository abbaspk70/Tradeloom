import type { Prisma } from '@prisma/client';
import { writeOwnPrices } from './own-prices';

describe('writeOwnPrices', () => {
  const tx = {
    planPrice: {
      updateMany: jest.fn(),
      findMany: jest.fn(),
      createMany: jest.fn(),
    },
  };
  const client = tx as unknown as Prisma.TransactionClient;

  beforeEach(() => {
    jest.clearAllMocks();
    tx.planPrice.updateMany.mockResolvedValue({ count: 1 });
    tx.planPrice.findMany.mockResolvedValue([
      { id: 'keep', currency: 'SEK', interval: 'month', amount: 9900 },
      { id: 'changed', currency: 'SEK', interval: 'year', amount: 99000 },
      { id: 'dropped', currency: 'EUR', interval: 'month', amount: 900 },
    ]);
  });

  it("stops the shop's own prices on other plans, also without new prices", async () => {
    const result = await writeOwnPrices(client, 't1', 'chat', undefined);
    expect(tx.planPrice.updateMany).toHaveBeenCalledWith({
      where: { tenantId: 't1', current: true, planKey: { not: 'chat' } },
      data: { current: false },
    });
    expect(tx.planPrice.findMany).not.toHaveBeenCalled();
    expect(result).toEqual({ added: 0, stopped: 1 });
  });

  it('keeps an unchanged amount, makes a changed one a new row, stops a left-out one', async () => {
    const result = await writeOwnPrices(client, 't1', 'chat', [
      { currency: 'SEK', interval: 'month', amount: 9900 },
      { currency: 'SEK', interval: 'year', amount: 89000 },
      { currency: 'EUR', interval: 'year', amount: 8000 },
    ]);
    expect(tx.planPrice.updateMany).toHaveBeenLastCalledWith({
      where: { id: { in: ['changed', 'dropped'] }, tenantId: 't1' },
      data: { current: false },
    });
    expect(tx.planPrice.createMany).toHaveBeenCalledWith({
      data: [
        {
          currency: 'SEK',
          interval: 'year',
          amount: 89000,
          planKey: 'chat',
          tenantId: 't1',
          current: true,
        },
        {
          currency: 'EUR',
          interval: 'year',
          amount: 8000,
          planKey: 'chat',
          tenantId: 't1',
          current: true,
        },
      ],
    });
    expect(result).toEqual({ added: 2, stopped: 3 });
  });

  it('an empty list stops them all', async () => {
    await writeOwnPrices(client, 't1', 'chat', []);
    expect(tx.planPrice.updateMany).toHaveBeenLastCalledWith({
      where: { id: { in: ['keep', 'changed', 'dropped'] }, tenantId: 't1' },
      data: { current: false },
    });
    expect(tx.planPrice.createMany).not.toHaveBeenCalled();
  });
});
