import type { PrismaService } from '@app/shared';
import { ChatSimpleServices, hasSimpleServices } from './chat-simple-services';

describe('ChatSimpleServices', () => {
  // The shop's plan's number (Tenant.chatServices)
  const LIMIT = 200;
  const at = new Date('2026-12-26T10:00:00Z');
  const row = {
    id: 'cs1',
    tenantId: 't1',
    name: 'Däckbyte',
    category: null,
    price: { toString: () => '499.00' },
    priceIsFrom: false,
    priceTo: null,
    duration: null,
    description: null,
    link: null,
    bookingLink: null,
    createdAt: at,
    updatedAt: at,
  };
  const tx = {
    chatSimpleService: {
      create: jest.fn(),
      updateMany: jest.fn(),
      findFirstOrThrow: jest.fn(),
      deleteMany: jest.fn(),
    },
    chatKnowledge: { create: jest.fn(), deleteMany: jest.fn() },
    tenant: { findUnique: jest.fn() },
  };
  const prisma = {
    chatSimpleService: { findMany: jest.fn(), count: jest.fn() },
    tenant: { findUnique: jest.fn() },
    $transaction: jest.fn((fn: (client: typeof tx) => Promise<unknown>) =>
      fn(tx),
    ),
  };
  const service = new ChatSimpleServices(prisma as unknown as PrismaService);
  const dto = { name: 'Däckbyte', price: 499, priceIsFrom: undefined };

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.chatSimpleService.count.mockResolvedValue(0);
    prisma.tenant.findUnique.mockResolvedValue({ chatServices: LIMIT });
    tx.chatSimpleService.create.mockResolvedValue(row);
    tx.chatSimpleService.updateMany.mockResolvedValue({ count: 1 });
    tx.chatSimpleService.findFirstOrThrow.mockResolvedValue(row);
    tx.chatSimpleService.deleteMany.mockResolvedValue({ count: 1 });
    tx.tenant.findUnique.mockResolvedValue({
      features: ['chat'],
      businessProfile: null,
    });
  });

  it('lists the shop’s services only, oldest first, prices as numbers', async () => {
    prisma.chatSimpleService.findMany.mockResolvedValue([row]);
    const [listed] = await service.list('t1');
    expect(prisma.chatSimpleService.findMany).toHaveBeenCalledWith({
      where: { tenantId: 't1' },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    expect(listed).toMatchObject({ id: 'cs1', price: 499, priceIsFrom: false });
    expect(listed).not.toHaveProperty('tenantId');
  });

  it('creates a service and its fact in one transaction for a chat-only shop', async () => {
    await service.create('t1', dto);
    expect(tx.chatSimpleService.create).toHaveBeenCalledWith({
      data: {
        tenantId: 't1',
        name: 'Däckbyte',
        category: null,
        price: 499,
        priceTo: null,
        duration: null,
        description: null,
        link: null,
        bookingLink: null,
      },
    });
    expect(tx.chatKnowledge.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        tenantId: 't1',
        sourceType: 'chat_service',
        sourceId: 'cs1',
      }) as unknown,
    });
  });

  it('keeps the list of a shop with `catalog` without facts', async () => {
    tx.tenant.findUnique.mockResolvedValue({
      features: ['chat', 'catalog'],
      businessProfile: null,
    });
    await service.create('t1', dto);
    expect(tx.chatSimpleService.create).toHaveBeenCalled();
    expect(tx.chatKnowledge.create).not.toHaveBeenCalled();
  });

  it('refuses more than the shop’s plan gives (409)', async () => {
    prisma.chatSimpleService.count.mockResolvedValue(LIMIT);
    await expect(service.create('t1', dto)).rejects.toMatchObject({
      status: 409,
      response: { values: { max: LIMIT } },
    });
    expect(prisma.tenant.findUnique).toHaveBeenCalledWith({
      where: { id: 't1' },
      select: { chatServices: true },
    });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('adds past 200 when the plan gives more', async () => {
    prisma.chatSimpleService.count.mockResolvedValue(LIMIT);
    prisma.tenant.findUnique.mockResolvedValue({ chatServices: 2000 });
    await service.create('t1', dto);
    expect(tx.chatSimpleService.create).toHaveBeenCalled();
  });

  it('updates by id and tenant, replacing the fact; null clears, an absent “from” is kept', async () => {
    await service.update('t1', 'cs1', { ...dto, price: null, link: null });
    expect(tx.chatSimpleService.updateMany).toHaveBeenCalledWith({
      where: { id: 'cs1', tenantId: 't1' },
      data: {
        name: 'Däckbyte',
        category: null,
        price: null,
        priceTo: null,
        duration: null,
        description: null,
        link: null,
        bookingLink: null,
      },
    });
    expect(tx.chatKnowledge.deleteMany).toHaveBeenCalledWith({
      where: { tenantId: 't1', sourceType: 'chat_service', sourceId: 'cs1' },
    });
    expect(tx.chatKnowledge.create).toHaveBeenCalled();
  });

  it('changes nothing of another shop’s service (404)', async () => {
    tx.chatSimpleService.updateMany.mockResolvedValue({ count: 0 });
    await expect(service.update('t1', 'cs9', dto)).rejects.toMatchObject({
      status: 404,
    });
    tx.chatSimpleService.deleteMany.mockResolvedValue({ count: 0 });
    await expect(service.delete('t1', 'cs9')).rejects.toMatchObject({
      status: 404,
    });
    expect(tx.chatKnowledge.create).not.toHaveBeenCalled();
  });

  it('deletes by id and tenant with its fact', async () => {
    await expect(service.delete('t1', 'cs1')).resolves.toEqual({
      success: true,
    });
    expect(tx.chatSimpleService.deleteMany).toHaveBeenCalledWith({
      where: { id: 'cs1', tenantId: 't1' },
    });
    expect(tx.chatKnowledge.deleteMany).toHaveBeenCalledWith({
      where: { tenantId: 't1', sourceType: 'chat_service', sourceId: 'cs1' },
    });
  });

  describe('import', () => {
    const existing = { ...row, price: { toString: () => '499' } };
    const same = {
      name: 'Däckbyte',
      category: null,
      price: 499,
      priceIsFrom: false,
      priceTo: null,
      duration: null,
      description: null,
      link: null,
      bookingLink: null,
    };
    beforeEach(() => {
      prisma.chatSimpleService.findMany.mockResolvedValue([
        { ...existing, price: 499 },
      ]);
    });

    it('a dry run says what would be added, updated and left, writing nothing', async () => {
      const result = await service.import('t1', {
        dryRun: true,
        removeMissing: false,
        rows: [
          { ...same, name: 'DÄCKBYTE' },
          { name: 'Hjulinställning', price: 900, priceIsFrom: undefined },
        ],
      });
      // The name in another case matches; it is renamed, so updated
      expect(result).toEqual({
        dryRun: true,
        created: 1,
        updated: 1,
        unchanged: 0,
        removed: 0,
        rows: [
          { name: 'DÄCKBYTE', action: 'update' },
          { name: 'Hjulinställning', action: 'create' },
        ],
      });
      expect(prisma.chatSimpleService.findMany).toHaveBeenCalledWith({
        where: { tenantId: 't1' },
      });
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('leaves an identical row alone and writes the rest with their facts, scoped to the shop', async () => {
      const result = await service.import('t1', {
        dryRun: false,
        removeMissing: false,
        rows: [same, { name: 'Balansering', price: 200, priceIsFrom: true }],
      });
      expect(result).toMatchObject({ created: 1, updated: 0, unchanged: 1 });
      expect(tx.chatSimpleService.updateMany).not.toHaveBeenCalled();
      expect(tx.chatSimpleService.create).toHaveBeenCalledWith({
        data: {
          tenantId: 't1',
          name: 'Balansering',
          category: null,
          price: 200,
          priceIsFrom: true,
          priceTo: null,
          duration: null,
          description: null,
          link: null,
          bookingLink: null,
        },
      });
      expect(tx.chatKnowledge.create).toHaveBeenCalledTimes(1);
    });

    it('updates a match by id and tenant; an empty cell clears its field', async () => {
      await service.import('t1', {
        dryRun: false,
        removeMissing: false,
        rows: [{ ...same, price: null }],
      });
      expect(tx.chatSimpleService.updateMany).toHaveBeenCalledWith({
        where: { id: 'cs1', tenantId: 't1' },
        data: { ...same, price: null },
      });
    });

    it('removes the services the file does not name only when asked, with their facts', async () => {
      prisma.chatSimpleService.findMany.mockResolvedValue([
        { ...existing, price: 499 },
        { ...row, id: 'cs2', name: 'Gammal' },
      ]);
      const kept = await service.import('t1', {
        dryRun: true,
        removeMissing: false,
        rows: [same],
      });
      expect(kept.removed).toBe(0);
      const result = await service.import('t1', {
        dryRun: false,
        removeMissing: true,
        rows: [same],
      });
      expect(result).toMatchObject({ unchanged: 1, removed: 1 });
      expect(result.rows).toContainEqual({ name: 'Gammal', action: 'remove' });
      expect(tx.chatSimpleService.deleteMany).toHaveBeenCalledWith({
        where: { id: { in: ['cs2'] }, tenantId: 't1' },
      });
      expect(tx.chatKnowledge.deleteMany).toHaveBeenCalledWith({
        where: {
          tenantId: 't1',
          sourceType: 'chat_service',
          sourceId: { in: ['cs2'] },
        },
      });
    });

    it('counts the removed ones against the limit', async () => {
      prisma.chatSimpleService.findMany.mockResolvedValue(
        Array.from({ length: LIMIT }, (_, i) => ({
          ...row,
          id: `cs${i}`,
          name: `S${i}`,
        })),
      );
      const result = await service.import('t1', {
        dryRun: true,
        removeMissing: true,
        rows: [{ name: 'New', priceIsFrom: undefined }],
      });
      expect(result).toMatchObject({
        created: 1,
        removed: LIMIT,
      });
    });

    it('refuses a name twice in the file (400) and a list over the limit (409)', async () => {
      await expect(
        service.import('t1', {
          dryRun: true,
          removeMissing: false,
          rows: [
            { name: 'A', priceIsFrom: undefined },
            { name: ' a ', priceIsFrom: undefined },
          ],
        }),
      ).rejects.toMatchObject({ status: 400 });
      prisma.chatSimpleService.findMany.mockResolvedValue(
        Array.from({ length: LIMIT }, (_, i) => ({
          ...row,
          id: `cs${i}`,
          name: `S${i}`,
        })),
      );
      await expect(
        service.import('t1', {
          dryRun: true,
          removeMissing: false,
          rows: [{ name: 'New', priceIsFrom: undefined }],
        }),
      ).rejects.toMatchObject({ status: 409 });
    });
  });

  it('answers from the own list only with `chat` and without `catalog`', () => {
    expect(hasSimpleServices(['chat'])).toBe(true);
    expect(hasSimpleServices(['chat', 'catalog'])).toBe(false);
    expect(hasSimpleServices(['catalog'])).toBe(false);
  });
});
