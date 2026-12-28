import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { loadTradeInDevice } from '@app/shared';
import type {
  CreateTradeInRequestDto,
  EmailJob,
  EmailOutbox,
  PrismaService,
  TradeInDevice,
} from '@app/shared';
import { TradeInRequestService, erasesAt } from './trade-in-request.service';

jest.mock('@app/shared', () => ({
  ...jest.requireActual<object>('@app/shared'),
  loadTradeInDevice: jest.fn(),
}));
const loadDevice = loadTradeInDevice as jest.MockedFunction<
  typeof loadTradeInDevice
>;

// A mocked Prisma call's argument, typed loosely for the assertions
interface CallArgs {
  where: Record<string, unknown> & { OR?: unknown[] };
  data: Record<string, unknown> & { devices: { create: unknown[] } };
}
const argOf = (mock: jest.Mock, call = 0): CallArgs =>
  (mock.mock.calls as unknown[][])[call][0] as CallArgs;

const TENANT = 'tenant-1';
const DEVICE: TradeInDevice = {
  roundingStep: 50,
  attributes: [],
  storageLabel: 'Lagring',
  prices: [{ attributeValueId: 'size-256', storage: '256 GB', price: 4600 }],
  questions: [
    {
      key: 'screen',
      label: 'Skärmens skick',
      multiple: false,
      answers: [
        { key: 'perfect', label: 'Perfekt', percent: 0 },
        { key: 'scratches', label: 'Repor', percent: 10 },
      ],
    },
  ],
};

const dto = (
  over: Partial<CreateTradeInRequestDto> = {},
): CreateTradeInRequestDto => ({
  customer: {
    name: 'Anna Andersson',
    email: 'anna@example.com',
    phone: '0701234567',
    street: 'Gatan 1',
    postalCode: '11122',
    city: 'Stockholm',
  },
  payout: { method: 'swish', swishNumber: '0701234567' },
  devices: [
    {
      device: 'iphone-15-pro',
      storage: 'size-256',
      attributes: {},
      answers: { screen: 'scratches' },
    },
  ],
  acceptedTerms: true,
  ...over,
});

// The operator's trade-in periods, saved long ago (they count)
const retention = (over: object = {}) => ({
  tradeInClosedMonths: 3,
  tradeInOpenMonths: null,
  updatedAt: new Date('2026-01-01T00:00:00Z'),
  ...over,
});

function setUp() {
  const tradeInRequest = {
    findFirst: jest.fn(),
    findMany: jest.fn(),
    count: jest.fn(),
    create: jest.fn(),
    updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    deleteMany: jest.fn(),
  };
  const tradeInRequestDevice = {
    updateMany: jest.fn().mockResolvedValue({ count: 1 }),
  };
  const prisma = {
    entity: {
      findMany: jest
        .fn()
        .mockResolvedValue([
          { id: 'entity-1', name: 'iPhone 15 Pro', slug: 'iphone-15-pro' },
        ]),
    },
    tradeInRequest,
    tradeInRequestDevice,
    retentionSettings: {
      findUniqueOrThrow: jest.fn().mockResolvedValue(retention()),
    },
    $transaction: jest.fn(),
  };
  prisma.$transaction.mockImplementation((arg: unknown) =>
    typeof arg === 'function'
      ? (arg as (tx: unknown) => Promise<unknown>)(prisma)
      : Promise.all(arg as Promise<unknown>[]),
  );
  const emails = { queue: jest.fn().mockResolvedValue(undefined) };
  const service = new TradeInRequestService(
    prisma as unknown as PrismaService,
    emails as unknown as EmailOutbox,
  );
  return { service, prisma, tradeInRequest, tradeInRequestDevice, emails };
}

// A stored request row as Prisma returns it
const row = (over: object = {}) => ({
  id: 'request-1',
  tenantId: TENANT,
  number: 1001,
  status: 'received',
  customerName: 'Anna Andersson',
  email: 'anna@example.com',
  phone: '0701234567',
  street: 'Gatan 1',
  postalCode: '11122',
  city: 'Stockholm',
  shopifyCustomerId: null,
  payoutMethod: 'store_credit',
  payoutDetails: null,
  offerTotal: new Prisma.Decimal(4100),
  note: null,
  customerNote: null,
  returnMethod: null,
  closedAt: null,
  erasedAt: null,
  createdAt: new Date('2026-12-06T10:00:00Z'),
  updatedAt: new Date('2026-12-06T10:00:00Z'),
  devices: [
    {
      id: 'device-1',
      entityId: 'entity-1',
      deviceName: 'iPhone 15 Pro',
      storage: '256 GB',
      attributes: [],
      answers: [],
      basePrice: new Prisma.Decimal(4600),
      offer: new Prisma.Decimal(4100),
      finalPrice: null,
    },
  ],
  ...over,
});

beforeAll(() => {
  process.env.DATA_ENCRYPTION_KEYS = `test:${Buffer.alloc(32, 7).toString('base64')}`;
  process.env.DATA_ENCRYPTION_ACTIVE_KEY = 'test';
});

beforeEach(() => {
  loadDevice.mockReset();
  loadDevice.mockResolvedValue(DEVICE);
});

describe('TradeInRequestService.create', () => {
  it('recalculates the offer, seals the payout and numbers the request from 1001', async () => {
    const { service, tradeInRequest } = setUp();
    tradeInRequest.findFirst.mockResolvedValue(null);
    tradeInRequest.create.mockResolvedValue({ id: 'request-1', number: 1001 });

    const receipt = await service.create(TENANT, '42', dto());

    // 4600 − 10 % = 4140 → 4100 (step 50)
    expect(receipt).toEqual({
      number: 1001,
      offerTotal: 4100,
      devices: [
        { deviceName: 'iPhone 15 Pro', storage: '256 GB', offer: 4100 },
      ],
    });
    expect(loadDevice).toHaveBeenCalledWith(
      expect.anything(),
      TENANT,
      'entity-1',
    );
    const data = argOf(tradeInRequest.create).data;
    expect(data).toMatchObject({
      tenantId: TENANT,
      number: 1001,
      shopifyCustomerId: '42',
      payoutMethod: 'swish',
      offerTotal: 4100,
    });
    expect(data.payoutDetails).toMatch(/^enc:v1:test:/);
    expect(data.payoutDetails).not.toContain('0701234567');
    expect(data.devices.create[0]).toMatchObject({
      tenantId: TENANT,
      entityId: 'entity-1',
      basePrice: 4600,
      offer: 4100,
      position: 0,
    });
  });

  it('queues the customer’s confirmation and the shop’s alert once, without payout details', async () => {
    const { service, tradeInRequest, emails } = setUp();
    tradeInRequest.findFirst.mockResolvedValue(null);
    tradeInRequest.create.mockResolvedValue({ id: 'request-1', number: 1001 });
    await service.create(TENANT, null, dto());

    const data = {
      number: 1001,
      devices: [
        {
          name: 'iPhone 15 Pro',
          storage: '256 GB',
          offer: 4100,
          finalPrice: null,
        },
      ],
      offerTotal: 4100,
      payoutMethod: 'swish',
    };
    const ref = { resourceType: 'trade_in_request', resourceId: 'request-1' };
    expect(emails.queue).toHaveBeenCalledWith({
      tenantId: TENANT,
      kind: 'trade_in_request_received',
      to: dto().customer.email,
      data: { ...data, customerName: dto().customer.name },
      ref,
      onceKey: 'trade_in_request:request-1:received',
    });
    expect(emails.queue).toHaveBeenCalledWith({
      tenantId: TENANT,
      kind: 'trade_in_request_alert',
      data,
      ref,
      onceKey: 'trade_in_request:request-1:alert',
    });
    expect(JSON.stringify(emails.queue.mock.calls)).not.toContain('0701234567');
  });

  it('keeps the request and its receipt when the emails cannot be queued', async () => {
    const { service, tradeInRequest, emails } = setUp();
    tradeInRequest.findFirst.mockResolvedValue(null);
    tradeInRequest.create.mockResolvedValue({ id: 'request-1', number: 1001 });
    emails.queue.mockRejectedValue(new Error('Redis down'));
    await expect(service.create(TENANT, null, dto())).resolves.toMatchObject({
      number: 1001,
    });
  });

  it('stores no payout details for store credit', async () => {
    const { service, tradeInRequest } = setUp();
    tradeInRequest.findFirst.mockResolvedValue({ number: 1010 });
    tradeInRequest.create.mockResolvedValue({ id: 'r', number: 1011 });
    await service.create(
      TENANT,
      null,
      dto({ payout: { method: 'store_credit' } }),
    );
    expect(argOf(tradeInRequest.create).data).toMatchObject({
      number: 1011,
      payoutDetails: null,
    });
  });

  it('takes the next number when another request took it meanwhile', async () => {
    const { service, tradeInRequest } = setUp();
    tradeInRequest.findFirst
      .mockResolvedValueOnce({ number: 1001 })
      .mockResolvedValueOnce({ number: 1002 });
    tradeInRequest.create
      .mockRejectedValueOnce(
        new Prisma.PrismaClientKnownRequestError('taken', {
          code: 'P2002',
          clientVersion: 'test',
        }),
      )
      .mockResolvedValueOnce({ id: 'r', number: 1003 });
    await expect(service.create(TENANT, null, dto())).resolves.toMatchObject({
      number: 1003,
    });
  });

  it('refuses the basket, naming every problem, when a device is unknown, unpriced or wrongly answered', async () => {
    const { service, tradeInRequest } = setUp();
    const basket = dto({
      devices: [
        { device: 'unknown', storage: null, attributes: {}, answers: {} },
        {
          device: 'iphone-15-pro',
          storage: 'size-256',
          attributes: {},
          answers: { screen: 'cracked' },
        },
      ],
    });
    const error: unknown = await service
      .create(TENANT, null, basket)
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(BadRequestException);
    expect((error as BadRequestException).getResponse()).toMatchObject({
      message: [
        'unknown is not bought',
        'iPhone 15 Pro: an answer to "Skärmens skick" is not offered',
      ],
    });
    expect(tradeInRequest.create).not.toHaveBeenCalled();
  });

  it('refuses a device without prices', async () => {
    const { service } = setUp();
    loadDevice.mockResolvedValue({ ...DEVICE, prices: [] });
    await expect(service.create(TENANT, null, dto())).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });
});

describe('TradeInRequestService reads', () => {
  it('finds one request in the tenant only and decrypts its payout', async () => {
    const { service, tradeInRequest } = setUp();
    tradeInRequest.findFirst.mockResolvedValue(null);
    tradeInRequest.create.mockResolvedValue({ id: 'r', number: 1001 });
    await service.create(TENANT, null, dto());
    const sealed = argOf(tradeInRequest.create).data.payoutDetails;

    tradeInRequest.findFirst.mockResolvedValue(
      row({ payoutMethod: 'swish', payoutDetails: sealed }),
    );
    const found = await service.findOne(TENANT, 'request-1');
    expect(tradeInRequest.findFirst).toHaveBeenLastCalledWith(
      expect.objectContaining({ where: { id: 'request-1', tenantId: TENANT } }),
    );
    expect(found.payout).toEqual({ swishNumber: '0701234567' });
    expect(found).toMatchObject({ offerTotal: 4100, finalTotal: null });

    tradeInRequest.findFirst.mockResolvedValue(null);
    await expect(service.findOne(TENANT, 'other')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('lists a page in the tenant, searching by number, name, email or phone', async () => {
    const { service, tradeInRequest } = setUp();
    tradeInRequest.findMany.mockResolvedValue([row()]);
    tradeInRequest.count.mockResolvedValue(1);
    const page = await service.findAll(TENANT, {
      page: 1,
      limit: 50,
      status: 'received',
      search: '#1001',
    });
    const where = argOf(tradeInRequest.findMany).where;
    expect(where).toMatchObject({ tenantId: TENANT, status: 'received' });
    expect(where.OR?.[0]).toEqual({ number: 1001 });
    expect(page.meta.total).toBe(1);
    expect(page.data[0]).toMatchObject({ number: 1001, deviceCount: 1 });
  });
});

describe('TradeInRequestService.update', () => {
  it('closes on paid, sets final prices of its own devices, scoped by tenant', async () => {
    const { service, tradeInRequest, tradeInRequestDevice } = setUp();
    tradeInRequest.findFirst.mockResolvedValue(row());
    await service.update(TENANT, 'request-1', {
      status: 'paid',
      devices: [{ id: 'device-1', finalPrice: 3900 }],
    });
    const update = argOf(tradeInRequest.updateMany);
    expect(update.where).toEqual({ id: 'request-1', tenantId: TENANT });
    expect(update.data.status).toBe('paid');
    expect(update.data.closedAt).toBeInstanceOf(Date);
    expect(tradeInRequestDevice.updateMany).toHaveBeenCalledWith({
      where: { id: 'device-1', requestId: 'request-1', tenantId: TENANT },
      data: { finalPrice: 3900 },
    });
  });

  it('keeps the first closing date, and reopening clears it', async () => {
    const { service, tradeInRequest } = setUp();
    const closedAt = new Date('2026-12-01T00:00:00Z');
    tradeInRequest.findFirst.mockResolvedValue(
      row({ status: 'paid', closedAt }),
    );
    await service.update(TENANT, 'request-1', { status: 'returned' });
    expect(argOf(tradeInRequest.updateMany).data.closedAt).toEqual(closedAt);
    await service.update(TENANT, 'request-1', { status: 'checked' });
    expect(argOf(tradeInRequest.updateMany, 1).data.closedAt).toBeNull();
  });

  it('refuses a device of another request', async () => {
    const { service, tradeInRequest } = setUp();
    tradeInRequest.findFirst.mockResolvedValue(row());
    await expect(
      service.update(TENANT, 'request-1', {
        devices: [{ id: 'not-mine', finalPrice: 1 }],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(tradeInRequest.updateMany).not.toHaveBeenCalled();
  });
});

describe('TradeInRequestService status emails', () => {
  const priced = (finalPrice: number, over: object = {}) =>
    row({
      devices: [
        { ...row().devices[0], finalPrice: new Prisma.Decimal(finalPrice) },
      ],
      ...over,
    });

  it('sends nothing without "Notify the customer"', async () => {
    const { service, tradeInRequest, emails } = setUp();
    tradeInRequest.findFirst.mockResolvedValue(row());
    await service.update(TENANT, 'request-1', { status: 'device_arrived' });
    expect(emails.queue).not.toHaveBeenCalled();
  });

  it('emails the customer once per status, after the status is saved', async () => {
    const { service, tradeInRequest, emails } = setUp();
    tradeInRequest.findFirst
      .mockResolvedValueOnce(row())
      .mockResolvedValueOnce(row({ status: 'device_arrived' }));
    await service.update(TENANT, 'request-1', {
      status: 'device_arrived',
      notifyCustomer: true,
    });
    expect(tradeInRequest.updateMany).toHaveBeenCalled();
    expect(emails.queue).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: TENANT,
        kind: 'trade_in_device_arrived',
        to: 'anna@example.com',
        ref: { resourceType: 'trade_in_request', resourceId: 'request-1' },
        onceKey: 'trade_in_request:request-1:device_arrived',
      }),
    );
  });

  it('sends nothing when the status stays the same', async () => {
    const { service, tradeInRequest, emails } = setUp();
    tradeInRequest.findFirst.mockResolvedValue(
      row({ status: 'device_arrived' }),
    );
    await service.update(TENANT, 'request-1', {
      status: 'device_arrived',
      notifyCustomer: true,
    });
    expect(emails.queue).not.toHaveBeenCalled();
  });

  it('picks the lower final price email, with the note to the customer', async () => {
    const { service, tradeInRequest, emails } = setUp();
    tradeInRequest.findFirst
      .mockResolvedValueOnce(row({ status: 'checked' }))
      .mockResolvedValueOnce(
        priced(3500, {
          status: 'final_price',
          customerNote: 'Spricka i skärmen',
        }),
      );
    await service.update(TENANT, 'request-1', {
      status: 'final_price',
      customerNote: 'Spricka i skärmen',
      devices: [{ id: 'device-1', finalPrice: 3500 }],
      notifyCustomer: true,
    });
    expect(argOf(tradeInRequest.updateMany).data.customerNote).toBe(
      'Spricka i skärmen',
    );
    const [job] = emails.queue.mock.calls[0] as [EmailJob];
    expect(job).toMatchObject({
      kind: 'trade_in_final_price_lower',
      data: {
        finalTotal: 3500,
        offerTotal: 4100,
        customerNote: 'Spricka i skärmen',
        devices: [{ offer: 4100, finalPrice: 3500 }],
      },
      onceKey: 'trade_in_request:request-1:final_price',
    });
  });

  it('picks the confirmed final price email when the price is the offer', async () => {
    const { service, tradeInRequest, emails } = setUp();
    tradeInRequest.findFirst
      .mockResolvedValueOnce(priced(4100, { status: 'checked' }))
      .mockResolvedValueOnce(priced(4100, { status: 'final_price' }));
    await service.update(TENANT, 'request-1', {
      status: 'final_price',
      notifyCustomer: true,
    });
    expect(emails.queue).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'trade_in_final_price_confirmed' }),
    );
  });

  it('refuses to notify a final price or payment while a device has no final price', async () => {
    const { service, tradeInRequest, emails } = setUp();
    tradeInRequest.findFirst.mockResolvedValue(row({ status: 'checked' }));
    for (const status of ['final_price', 'paid'] as const) {
      await expect(
        service.update(TENANT, 'request-1', { status, notifyCustomer: true }),
      ).rejects.toThrow('Enter a final price for every device');
    }
    expect(tradeInRequest.updateMany).not.toHaveBeenCalled();
    expect(emails.queue).not.toHaveBeenCalled();
  });

  it('needs the return method to notify a return, and picks its version', async () => {
    const { service, tradeInRequest, emails } = setUp();
    tradeInRequest.findFirst.mockResolvedValue(
      priced(3500, { status: 'final_price' }),
    );
    await expect(
      service.update(TENANT, 'request-1', {
        status: 'returned',
        notifyCustomer: true,
      }),
    ).rejects.toThrow('Choose how the device goes back');
    expect(tradeInRequest.updateMany).not.toHaveBeenCalled();

    tradeInRequest.findFirst
      .mockResolvedValueOnce(priced(3500, { status: 'final_price' }))
      .mockResolvedValueOnce(
        priced(3500, { status: 'returned', returnMethod: 'pickup' }),
      );
    await service.update(TENANT, 'request-1', {
      status: 'returned',
      returnMethod: 'pickup',
      notifyCustomer: true,
    });
    expect(argOf(tradeInRequest.updateMany).data.returnMethod).toBe('pickup');
    expect(emails.queue).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'trade_in_returned_pickup',
        onceKey: 'trade_in_request:request-1:returned',
      }),
    );
  });

  it('refuses to notify when the personal data is erased', async () => {
    const { service, tradeInRequest } = setUp();
    tradeInRequest.findFirst.mockResolvedValue(
      row({ email: null, customerName: null, erasedAt: new Date() }),
    );
    await expect(
      service.update(TENANT, 'request-1', {
        status: 'device_arrived',
        notifyCustomer: true,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('keeps the saved status when the email cannot be queued', async () => {
    const { service, tradeInRequest, emails } = setUp();
    tradeInRequest.findFirst
      .mockResolvedValueOnce(row())
      .mockResolvedValueOnce(row({ status: 'device_arrived' }));
    emails.queue.mockRejectedValue(new Error('Redis down'));
    const saved = await service.update(TENANT, 'request-1', {
      status: 'device_arrived',
      notifyCustomer: true,
    });
    expect(saved.status).toBe('device_arrived');
  });
});

describe('TradeInRequestService erasure and delete', () => {
  it('erases personal data of requests closed over 3 months ago', async () => {
    const { service, tradeInRequest } = setUp();
    const now = new Date('2026-12-06T12:00:00Z');
    await service.eraseExpired(now);
    const { where, data } = argOf(tradeInRequest.updateMany);
    expect(where).toEqual({
      erasedAt: null,
      OR: [{ closedAt: { lt: new Date('2026-09-06T12:00:00Z') } }],
    });
    expect(data).toMatchObject({
      customerName: null,
      email: null,
      phone: null,
      street: null,
      postalCode: null,
      city: null,
      payoutDetails: null,
      customerNote: null,
      note: null,
      erasedAt: now,
    });
    expect(erasesAt(new Date('2026-12-06T12:00:00Z'), 3)).toEqual(
      new Date('2027-03-06T12:00:00Z'),
    );
  });

  it('also erases requests never closed and unchanged for the open period', async () => {
    const { service, prisma, tradeInRequest } = setUp();
    prisma.retentionSettings.findUniqueOrThrow.mockResolvedValue(
      retention({ tradeInClosedMonths: 1, tradeInOpenMonths: 12 }),
    );
    await service.eraseExpired(new Date('2026-12-06T12:00:00Z'));
    expect(argOf(tradeInRequest.updateMany).where).toEqual({
      erasedAt: null,
      OR: [
        { closedAt: { lt: new Date('2026-11-06T12:00:00Z') } },
        {
          closedAt: null,
          updatedAt: { lt: new Date('2025-12-06T12:00:00Z') },
        },
      ],
    });
  });

  it('erases nothing while a saved change of the periods is younger than a day', async () => {
    const { service, prisma, tradeInRequest } = setUp();
    prisma.retentionSettings.findUniqueOrThrow.mockResolvedValue(
      retention({ updatedAt: new Date('2026-12-06T02:00:00Z') }),
    );
    await expect(
      service.eraseExpired(new Date('2026-12-06T12:00:00Z')),
    ).resolves.toBe(0);
    expect(tradeInRequest.updateMany).not.toHaveBeenCalled();
  });

  it('deletes in the tenant only', async () => {
    const { service, tradeInRequest } = setUp();
    tradeInRequest.deleteMany.mockResolvedValue({ count: 0 });
    await expect(service.delete(TENANT, 'other')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(tradeInRequest.deleteMany).toHaveBeenCalledWith({
      where: { id: 'other', tenantId: TENANT },
    });
  });
});
