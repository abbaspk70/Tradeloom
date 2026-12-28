import type { PrismaService } from '@app/shared';
import type { PaymentsMode } from '@app/shared';
import { BillingSettingsService } from './billing-settings.service';
import type { StripeAccount } from '../stripe/stripe-account';

const settings = {
  trialDays: 14,
  trialMessages: 200,
  graceDays: 7,
  packMessages: 1000,
  packPriceSek: 14900,
  packPriceEur: 1400,
  approveSignupsByHand: true,
  priceNoticeDays: 30,
};

describe('BillingSettingsService', () => {
  const tx = {
    billingSettings: { update: jest.fn() },
    tenant: { updateMany: jest.fn() },
  };
  const prisma = {
    billingSettings: {
      findUniqueOrThrow: jest.fn(),
      updateMany: jest.fn(),
    },
    $transaction: jest.fn((run: (client: typeof tx) => Promise<unknown>) =>
      run(tx),
    ),
  };
  const serviceWith = (mode: PaymentsMode) =>
    new BillingSettingsService(
      prisma as unknown as PrismaService,
      { mode } as unknown as StripeAccount,
    );

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.billingSettings.findUniqueOrThrow.mockResolvedValue(settings);
    tx.tenant.updateMany.mockResolvedValue({ count: 0 });
    prisma.billingSettings.updateMany.mockResolvedValue({ count: 0 });
  });

  it('switches approval by hand off only while payments are on', async () => {
    const off = { ...settings, approveSignupsByHand: false };
    await expect(serviceWith('off').save(off)).rejects.toMatchObject({
      status: 400,
    });
    expect(tx.billingSettings.update).not.toHaveBeenCalled();

    await serviceWith('live').save(off);
    expect(tx.billingSettings.update).toHaveBeenCalledWith({
      where: { id: 1 },
      data: off,
    });
  });

  it('saves approval by hand on whatever the payments', async () => {
    await serviceWith('off').save(settings);
    expect(tx.billingSettings.update).toHaveBeenCalled();
  });

  it('switches approval by hand back on when the server starts without payments', async () => {
    await serviceWith('off').onModuleInit();
    expect(prisma.billingSettings.updateMany).toHaveBeenCalledWith({
      where: { id: 1, approveSignupsByHand: false },
      data: { approveSignupsByHand: true },
    });

    jest.clearAllMocks();
    await serviceWith('test').onModuleInit();
    expect(prisma.billingSettings.updateMany).not.toHaveBeenCalled();
  });
});
