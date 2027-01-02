import { ConflictException } from '@nestjs/common';
import { apiError } from '@app/shared';
import type { EmailOutbox, PrismaService } from '@app/shared';
import type { ChatPageQueue } from './chat-page-queue';
import { ChatPriceLists, holdsRead } from './chat-price-lists';
import type { ChatSimpleServices } from './chat-simple-services';
import * as pageFetch from './page-fetch';

const SHEET =
  'https://docs.google.com/spreadsheets/d/e/2PACX-abc_123/pub?gid=0&single=true&output=csv';

const row = (over: Record<string, unknown> = {}) => ({
  tenantId: 't1',
  url: 'https://shop.example/prices.csv',
  status: 'read',
  problem: null,
  created: 0,
  updated: 0,
  unchanged: 0,
  removed: 0,
  failures: 0,
  alerted: false,
  readAt: null,
  appliedAt: null,
  createdAt: new Date('2027-01-01T00:00:00Z'),
  updatedAt: new Date('2027-01-01T00:00:00Z'),
  ...over,
});

const result = (over: Record<string, number> = {}) => ({
  dryRun: true,
  created: 0,
  updated: 0,
  unchanged: 0,
  removed: 0,
  rows: [],
  ...over,
});

const CSV = 'Service,Price\nScreen,1990\nBattery,590\n';

describe('ChatPriceLists', () => {
  const prisma = {
    chatPriceList: {
      findUnique: jest.fn(),
      findUniqueOrThrow: jest.fn(),
      findMany: jest.fn(),
      upsert: jest.fn(),
      updateMany: jest.fn(),
      deleteMany: jest.fn(),
    },
    chatSettings: { findUnique: jest.fn() },
    tenant: { findUnique: jest.fn() },
    businessProfile: { findUnique: jest.fn() },
    user: { findMany: jest.fn() },
  };
  const services = { import: jest.fn() };
  const queue = { readPriceList: jest.fn(), readPriceLists: jest.fn() };
  const outbox = { queue: jest.fn() };
  const lists = new ChatPriceLists(
    prisma as unknown as PrismaService,
    services as unknown as ChatSimpleServices,
    queue as unknown as ChatPageQueue,
    outbox as unknown as EmailOutbox,
  );
  const fetchPage = jest.spyOn(pageFetch, 'fetchPage');

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.chatSettings.findUnique.mockResolvedValue({
      allowedOrigins: ['https://shop.example'],
    });
    prisma.tenant.findUnique.mockResolvedValue({
      features: ['chat'],
      name: 'Fix AB',
    });
    prisma.chatPriceList.findUnique.mockResolvedValue(row());
    prisma.chatPriceList.upsert.mockImplementation(
      ({ create }: { create: Record<string, unknown> }) =>
        Promise.resolve(row(create)),
    );
    prisma.businessProfile.findUnique.mockResolvedValue({ name: 'Fix Shop' });
    prisma.user.findMany.mockResolvedValue([
      { id: 'u1', email: 'admin@shop.example', language: 'sv' },
    ]);
    fetchPage.mockResolvedValue({
      url: 'https://shop.example/prices.csv',
      contentType: 'text/csv',
      body: CSV,
    });
  });

  describe('save', () => {
    it("takes an address on the shop's websites and reads it at once", async () => {
      const saved = await lists.save('t1', {
        url: 'https://shop.example/prices.csv',
      });
      expect(saved?.status).toBe('waiting');
      expect(prisma.chatPriceList.upsert).toHaveBeenCalledWith(
        expect.objectContaining({ where: { tenantId: 't1' } }),
      );
      expect(queue.readPriceList).toHaveBeenCalledWith('t1', false);
    });

    it('takes a Google Sheet published as CSV, not its own address', async () => {
      await expect(lists.save('t1', { url: SHEET })).resolves.toBeTruthy();
      await expect(
        lists.save('t1', {
          url: 'https://docs.google.com/spreadsheets/d/abc/edit#gid=0',
        }),
      ).rejects.toMatchObject({
        status: 400,
        response: { code: 'priceListSheetNotPublished' },
      });
    });

    it('refuses another website (400), and null stops reading', async () => {
      await expect(
        lists.save('t1', { url: 'https://other.example/prices.csv' }),
      ).rejects.toMatchObject({
        status: 400,
        response: {
          code: 'priceListNotAllowed',
          values: { origin: 'https://other.example' },
        },
      });
      expect(prisma.chatPriceList.upsert).not.toHaveBeenCalled();
      await expect(lists.save('t1', { url: null })).resolves.toBeNull();
      expect(prisma.chatPriceList.deleteMany).toHaveBeenCalledWith({
        where: { tenantId: 't1' },
      });
    });
  });

  it('is a 404 to read a list the shop has not saved', async () => {
    prisma.chatPriceList.updateMany.mockResolvedValue({ count: 0 });
    await expect(
      lists.readNow('t1', { applyRemovals: undefined }),
    ).rejects.toMatchObject({
      status: 404,
    });
    expect(queue.readPriceList).not.toHaveBeenCalled();
  });

  describe('apply', () => {
    it('applies the file as the list: dry run, then the import with removals', async () => {
      services.import
        .mockResolvedValueOnce(result({ created: 1, unchanged: 1 }))
        .mockResolvedValueOnce(
          result({ dryRun: false, created: 1, unchanged: 1 } as never),
        );
      const outcome = await lists.apply('t1', CSV, false);
      expect(outcome.status).toBe('read');
      expect(services.import).toHaveBeenNthCalledWith(1, 't1', {
        rows: [
          expect.objectContaining({ name: 'Screen', price: 1990 }),
          expect.objectContaining({ name: 'Battery', price: 590 }),
        ],
        removeMissing: true,
        dryRun: true,
      });
      expect(services.import).toHaveBeenNthCalledWith(
        2,
        't1',
        expect.objectContaining({ removeMissing: true, dryRun: false }),
      );
    });

    it('writes nothing when nothing changed', async () => {
      services.import.mockResolvedValueOnce(result({ unchanged: 2 }));
      const outcome = await lists.apply('t1', CSV, false);
      expect(outcome).toMatchObject({
        status: 'read',
        result: { unchanged: 2 },
      });
      expect(services.import).toHaveBeenCalledTimes(1);
    });

    it("refuses a file with rows the import can't read, naming them", async () => {
      const outcome = await lists.apply(
        't1',
        'Service,Price\nScreen,about 500\n',
        false,
      );
      expect(outcome).toEqual({
        status: 'failed',
        problem: {
          kind: 'file',
          count: 1,
          problems: [{ problem: 'notANumber', row: 2, value: 'about 500' }],
        },
      });
      expect(services.import).not.toHaveBeenCalled();
    });

    it('holds a file that would remove most of the services, applies it when asked', async () => {
      services.import.mockResolvedValue(result({ unchanged: 2, removed: 18 }));
      await expect(lists.apply('t1', CSV, false)).resolves.toEqual({
        status: 'held',
        problem: { kind: 'wouldRemove', removing: 18, existing: 20 },
      });
      expect(services.import).toHaveBeenCalledTimes(1);
      await expect(lists.apply('t1', CSV, true)).resolves.toMatchObject({
        status: 'read',
      });
    });

    it("keeps the import's refusal with its code (the plan's limit)", async () => {
      services.import.mockRejectedValue(
        new ConflictException(
          apiError('chatServiceLimitImport', {
            max: 200,
            existing: 150,
            adding: 80,
          }),
        ),
      );
      await expect(lists.apply('t1', CSV, false)).resolves.toMatchObject({
        status: 'failed',
        problem: {
          kind: 'import',
          code: 'chatServiceLimitImport',
          values: { max: 200, existing: 150, adding: 80 },
        },
      });
    });
  });

  describe('read', () => {
    it("stores an applied read's counts and clears a past problem", async () => {
      prisma.chatPriceList.findUnique.mockResolvedValue(
        row({ status: 'failed', failures: 2, alerted: true }),
      );
      services.import
        .mockResolvedValueOnce(result({ created: 2 }))
        .mockResolvedValueOnce(result({ created: 2 }));
      await lists.read('t1', false);
      expect(fetchPage).toHaveBeenCalledWith(
        'https://shop.example/prices.csv',
        expect.any(Function),
        'csv',
        pageFetch.PRICE_LIST_LIMITS,
      );
      expect(prisma.chatPriceList.updateMany).toHaveBeenCalledWith({
        where: { tenantId: 't1' },
        data: expect.objectContaining({
          status: 'read',
          created: 2,
          failures: 0,
          alerted: false,
        }) as unknown,
      });
      expect(outbox.queue).not.toHaveBeenCalled();
    });

    it('lets a published sheet redirect to Google’s file host, nowhere else', async () => {
      prisma.chatPriceList.findUnique.mockResolvedValue(row({ url: SHEET }));
      services.import.mockResolvedValue(result({ unchanged: 2 }));
      await lists.read('t1', false);
      const allowed = fetchPage.mock.calls[0][1];
      expect(allowed('https://docs.google.com')).toBe(true);
      expect(allowed('https://doc-0s-8c-sheets.googleusercontent.com')).toBe(
        true,
      );
      expect(allowed('https://shop.example')).toBe(true);
      expect(allowed('https://evil.example')).toBe(false);
      expect(allowed('https://n-abc-script.googleusercontent.com')).toBe(false);
    });

    it('emails the admins once when a read fails, not again the next night', async () => {
      fetchPage.mockRejectedValue(
        new pageFetch.PageReadError('The website answered 404'),
      );
      await lists.read('t1', false);
      expect(prisma.chatPriceList.updateMany).toHaveBeenCalledWith({
        where: { tenantId: 't1' },
        data: expect.objectContaining({
          status: 'failed',
          problem: { kind: 'read', message: 'The website answered 404' },
          failures: 1,
          alerted: true,
        }) as unknown,
      });
      expect(outbox.queue).toHaveBeenCalledWith(
        expect.objectContaining({
          tenantId: 't1',
          kind: 'chat_price_list_problem',
          to: 'admin@shop.example',
          language: 'sv',
          data: {
            shopName: 'Fix Shop',
            reason: 'read',
            removing: 0,
            existing: 0,
          },
        }),
      );
      outbox.queue.mockClear();
      prisma.chatPriceList.findUnique.mockResolvedValue(
        row({ status: 'failed', failures: 1, alerted: true }),
      );
      await lists.read('t1', false);
      expect(outbox.queue).not.toHaveBeenCalled();
    });

    it('waits for a second failed night before emailing about a passing error', async () => {
      fetchPage.mockRejectedValue(
        new pageFetch.PageReadError('The website did not answer in time', true),
      );
      await lists.read('t1', false);
      expect(outbox.queue).not.toHaveBeenCalled();
      prisma.chatPriceList.findUnique.mockResolvedValue(
        row({ status: 'failed', failures: 1 }),
      );
      await lists.read('t1', false);
      expect(outbox.queue).toHaveBeenCalledTimes(1);
    });

    it('skips a shop whose plan no longer has the chat', async () => {
      prisma.tenant.findUnique.mockResolvedValue({ features: [] });
      await lists.read('t1', false);
      expect(fetchPage).not.toHaveBeenCalled();
      expect(prisma.chatPriceList.updateMany).not.toHaveBeenCalled();
    });
  });

  it('queues every shop with the chat once a day', async () => {
    prisma.chatPriceList.findMany.mockResolvedValue([
      { tenantId: 't1' },
      { tenantId: 't2' },
    ]);
    await lists.queueAll(new Date('2027-01-02T03:00:00Z'));
    expect(prisma.chatPriceList.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { tenant: { features: { has: 'chat' } } },
      }),
    );
    expect(queue.readPriceLists).toHaveBeenCalledWith(
      ['t1', 't2'],
      '2027-01-02',
    );
  });

  it('holds only when more than half of at least 10 services would go', () => {
    expect(holdsRead(6, 10)).toBe(true);
    expect(holdsRead(5, 10)).toBe(false);
    expect(holdsRead(5, 5)).toBe(false);
  });
});
