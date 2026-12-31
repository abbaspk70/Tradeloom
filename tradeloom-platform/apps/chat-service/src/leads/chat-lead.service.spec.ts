import type { EmailOutbox, PrismaService } from '@app/shared';
import { DEFAULT_CHAT_SETTINGS } from '../chat-settings.service';
import { ChatLeadService, visitorCopyKey } from './chat-lead.service';

const vasastan = {
  id: 'loc1',
  name: 'Vasastan',
  street: 'Odengatan 1',
  postalCode: '113 22',
  city: 'Stockholm',
};

describe('ChatLeadService', () => {
  const tx = {
    chatLead: { create: jest.fn() },
    chatConversation: { updateMany: jest.fn() },
    chatMonth: { upsert: jest.fn() },
  };
  const prisma = {
    chatConversation: { findFirst: jest.fn() },
    chatMessage: { findMany: jest.fn() },
    businessProfile: { findUnique: jest.fn() },
    shopLocation: { findFirst: jest.fn() },
    $transaction: jest.fn((fn: (client: typeof tx) => Promise<unknown>) =>
      fn(tx),
    ),
  };
  const outbox = { queue: jest.fn() };
  const service = new ChatLeadService(
    prisma as unknown as PrismaService,
    outbox as unknown as EmailOutbox,
  );
  const shop = {
    tenantId: 't1',
    settings: DEFAULT_CHAT_SETTINGS,
    contactOnly: false,
  };
  const dto = {
    key: 'tl_chat_key',
    conversationId: 'c1',
    name: 'Ada',
    email: 'ada@example.test',
    question: 'Lagar ni tvättmaskiner?',
  };

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.chatConversation.findFirst.mockResolvedValue({
      id: 'c1',
      handOffReason: 'not_in_facts',
    });
    tx.chatLead.create.mockResolvedValue({ id: 'l1' });
    prisma.chatMessage.findMany.mockResolvedValue([
      { role: 'assistant', text: 'Fråga butiken.' },
      { role: 'user', text: 'Lagar ni tvättmaskiner?' },
    ]);
    prisma.businessProfile.findUnique.mockResolvedValue({
      email: 'shop@example.test',
    });
  });

  it('stores the lead on its widget conversation, then emails the shop the conversation in order', async () => {
    await expect(service.create(shop, dto)).resolves.toEqual({ success: true });
    expect(prisma.chatConversation.findFirst).toHaveBeenCalledWith({
      where: { id: 'c1', tenantId: 't1', channel: 'widget' },
      select: { id: true, handedOff: true, handOffReason: true },
    });
    // Counted: a lead, and a hand-off the bot had not made (the visitor opened the form)
    expect(tx.chatMonth.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({ leads: 1, handedOff: 1 }) as unknown,
      }),
    );
    expect(tx.chatLead.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          tenantId: 't1',
          conversationId: 'c1',
          phone: null,
          reason: 'not_in_facts',
        }) as unknown,
      }),
    );
    expect(tx.chatConversation.updateMany).toHaveBeenCalledWith({
      where: { id: 'c1', tenantId: 't1' },
      data: expect.objectContaining({ handedOff: true }) as unknown,
    });
    expect(outbox.queue).toHaveBeenCalledWith({
      tenantId: 't1',
      kind: 'chat_lead_alert',
      to: 'shop@example.test',
      data: {
        name: 'Ada',
        email: 'ada@example.test',
        phone: null,
        question: dto.question,
        preferredTime: null,
        location: null,
        conversation: [
          { role: 'user', text: 'Lagar ni tvättmaskiner?' },
          { role: 'assistant', text: 'Fråga butiken.' },
        ],
        leadId: 'l1',
      },
      ref: { resourceType: 'chat_lead', resourceId: 'l1' },
    });
  });

  it('keeps a booking request’s time on the lead and in the shop’s email', async () => {
    prisma.chatConversation.findFirst.mockResolvedValue({
      id: 'c1',
      handOffReason: 'booking',
    });
    await service.create(shop, { ...dto, preferredTime: 'tisdag em' });
    expect(tx.chatLead.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          preferredTime: 'tisdag em',
          reason: 'booking',
        }) as unknown,
      }),
    );
    expect(outbox.queue).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          preferredTime: 'tisdag em',
        }) as unknown,
      }),
    );
  });

  it('keeps the location the visitor chose, an active one of the shop’s, and names it to the shop', async () => {
    prisma.shopLocation.findFirst.mockResolvedValue(vasastan);
    await service.create(shop, { ...dto, locationId: 'loc1' });
    expect(prisma.shopLocation.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'loc1', tenantId: 't1', isActive: true },
      }),
    );
    expect(tx.chatLead.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ locationId: 'loc1' }) as unknown,
      }),
    );
    expect(outbox.queue).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ location: 'Vasastan' }) as unknown,
      }),
    );
  });

  it('refuses a location that is not the shop’s or not shown (400), and stores nothing', async () => {
    prisma.shopLocation.findFirst.mockResolvedValue(null);
    await expect(
      service.create(shop, { ...dto, locationId: 'other' }),
    ).rejects.toMatchObject({ status: 400 });
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(outbox.queue).not.toHaveBeenCalled();
  });

  it('prefers the chat’s hand-off address', async () => {
    await service.create(
      {
        ...shop,
        settings: {
          ...DEFAULT_CHAT_SETTINGS,
          handOffEmail: 'chat@example.test',
        },
      },
      dto,
    );
    expect(outbox.queue).toHaveBeenCalledWith(
      expect.objectContaining({ to: 'chat@example.test' }),
    );
    expect(prisma.businessProfile.findUnique).not.toHaveBeenCalled();
  });

  it('keeps the lead without an address to email', async () => {
    prisma.businessProfile.findUnique.mockResolvedValue(null);
    await expect(service.create(shop, dto)).resolves.toEqual({ success: true });
    expect(tx.chatLead.create).toHaveBeenCalled();
    expect(outbox.queue).not.toHaveBeenCalled();
  });

  it('sends no visitor’s copy unless the shop switched it on', async () => {
    await service.create(shop, dto);
    expect(outbox.queue).toHaveBeenCalledTimes(1);
    expect(outbox.queue).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'chat_lead_alert' }),
    );
  });

  it('switched on: the visitor gets a copy with nothing they typed, once a day per address', async () => {
    const on = {
      ...shop,
      settings: { ...DEFAULT_CHAT_SETTINGS, visitorCopy: true },
    };
    await service.create(on, dto);
    expect(outbox.queue).toHaveBeenLastCalledWith({
      tenantId: 't1',
      kind: 'chat_lead_received',
      to: 'ada@example.test',
      data: {},
      ref: { resourceType: 'chat_lead', resourceId: 'l1' },
      onceKey: visitorCopyKey('t1', 'ada@example.test', new Date()),
    });
  });

  it('switched on: also when the shop has no address; never to a phone-only visitor', async () => {
    const on = {
      ...shop,
      settings: { ...DEFAULT_CHAT_SETTINGS, visitorCopy: true },
    };
    prisma.businessProfile.findUnique.mockResolvedValue(null);
    await service.create(on, dto);
    expect(outbox.queue).toHaveBeenCalledTimes(1);
    expect(outbox.queue).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'chat_lead_received' }),
    );
    outbox.queue.mockClear();
    await service.create(on, { ...dto, email: null, phone: '070 111 22 33' });
    expect(outbox.queue).toHaveBeenCalledTimes(0);
  });

  it('keys the copy by shop, address (any case) and day, without the address itself', () => {
    const day = new Date('2026-12-25T08:00:00Z');
    const key = visitorCopyKey('t1', 'Ada@Example.test ', day);
    expect(key).toBe(
      visitorCopyKey(
        't1',
        'ada@example.test',
        new Date('2026-12-25T22:00:00Z'),
      ),
    );
    expect(key).not.toContain('ada');
    expect(key).toMatch(/^chat_lead_received:[0-9a-f]{32}:2026-12-25$/);
    expect(visitorCopyKey('t2', 'ada@example.test', day)).not.toBe(key);
    expect(
      visitorCopyKey(
        't1',
        'ada@example.test',
        new Date('2026-12-26T08:00:00Z'),
      ),
    ).not.toBe(key);
  });

  it('refuses another shop’s or a Try it conversation (404) and stores nothing', async () => {
    prisma.chatConversation.findFirst.mockResolvedValue(null);
    await expect(service.create(shop, dto)).rejects.toMatchObject({
      status: 404,
    });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});

describe('ChatLeadService: the shop’s side', () => {
  const mocks = {
    chatLead: {
      findMany: jest.fn(),
      count: jest.fn(),
      findFirst: jest.fn(),
      updateMany: jest.fn(),
    },
    chatMessage: { findMany: jest.fn() },
    user: { findFirst: jest.fn() },
    chatMonth: { upsert: jest.fn() },
    shopLocation: { findFirst: jest.fn() },
  };
  const prisma = {
    ...mocks,
    // A list's queries, or a status change's callback (run on the same mocks)
    $transaction: jest.fn(
      (
        queries:
          Promise<unknown>[] | ((client: typeof mocks) => Promise<unknown>),
      ) =>
        typeof queries === 'function' ? queries(mocks) : Promise.all(queries),
    ),
  };
  const service = new ChatLeadService(
    prisma as unknown as PrismaService,
    {} as EmailOutbox,
  );
  const created = new Date('2026-12-25T10:00:00Z');
  const lead = {
    id: 'l1',
    conversationId: 'c1',
    name: 'Ada',
    email: 'ada@example.test',
    phone: null,
    question: 'Lagar ni tvättmaskiner?',
    preferredTime: null,
    bookedTime: null,
    bookedAt: null,
    locationId: null,
    reason: 'not_in_facts',
    status: 'new',
    statusChangedAt: null,
    statusChangedBy: null,
    createdAt: created,
  };

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.chatLead.findMany.mockResolvedValue([]);
    prisma.chatLead.count.mockResolvedValue(0);
    prisma.chatLead.findFirst.mockResolvedValue(lead);
    prisma.chatLead.updateMany.mockResolvedValue({ count: 1 });
    prisma.chatMessage.findMany.mockResolvedValue([
      {
        id: 'm1',
        role: 'user',
        text: 'Lagar ni tvättmaskiner?',
        notAnswered: false,
        createdAt: created,
      },
    ]);
  });

  it('lists the shop’s leads of one status, newest first, one page', async () => {
    prisma.chatLead.count.mockResolvedValue(51);
    const page = await service.list('t1', {
      page: 2,
      limit: 50,
      status: 'new',
    });
    expect(prisma.chatLead.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { tenantId: 't1', status: 'new' },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: 50,
        take: 50,
      }),
    );
    expect(prisma.chatLead.count).toHaveBeenCalledWith({
      where: { tenantId: 't1', status: 'new' },
    });
    expect(page.meta).toEqual({ total: 51, page: 2, limit: 50, totalPages: 2 });
  });

  it('lists every status without a filter', async () => {
    await service.list('t1', { page: 1, limit: 50 });
    expect(prisma.chatLead.count).toHaveBeenCalledWith({
      where: { tenantId: 't1' },
    });
  });

  it('reads one lead with its conversation, within the shop, without ids it does not need', async () => {
    const result = await service.findOne('t1', 'l1');
    expect(prisma.chatLead.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'l1', tenantId: 't1' } }),
    );
    expect(prisma.chatMessage.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { tenantId: 't1', conversationId: 'c1' },
      }),
    );
    expect(prisma.user.findFirst).not.toHaveBeenCalled();
    expect(result).toEqual({
      id: 'l1',
      name: 'Ada',
      email: 'ada@example.test',
      phone: null,
      question: 'Lagar ni tvättmaskiner?',
      preferredTime: null,
      bookedTime: null,
      bookedAt: null,
      locationId: null,
      reason: 'not_in_facts',
      status: 'new',
      statusChangedAt: null,
      createdAt: '2026-12-25T10:00:00.000Z',
      statusChangedByName: null,
      messages: [
        {
          id: 'm1',
          role: 'user',
          text: 'Lagar ni tvättmaskiner?',
          notAnswered: false,
          createdAt: '2026-12-25T10:00:00.000Z',
        },
      ],
    });
  });

  it('names who changed the status, looked up within the shop', async () => {
    prisma.chatLead.findFirst.mockResolvedValue({
      ...lead,
      status: 'contacted',
      statusChangedAt: created,
      statusChangedBy: 'u1',
    });
    prisma.user.findFirst.mockResolvedValue({
      firstName: 'Bo',
      lastName: 'Ek',
    });
    const result = await service.findOne('t1', 'l1');
    expect(prisma.user.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'u1', tenantId: 't1' } }),
    );
    expect(result.statusChangedByName).toBe('Bo Ek');
  });

  it('refuses another shop’s lead (404)', async () => {
    prisma.chatLead.findFirst.mockResolvedValue(null);
    await expect(service.findOne('t2', 'l1')).rejects.toMatchObject({
      status: 404,
    });
  });

  it('sets the status by id and tenant, with who and when', async () => {
    await service.update('t1', 'l1', 'u1', { status: 'contacted' });
    expect(prisma.chatLead.updateMany).toHaveBeenCalledWith({
      where: { id: 'l1', tenantId: 't1' },
      data: {
        status: 'contacted',
        statusChangedAt: expect.any(Date) as unknown,
        statusChangedBy: 'u1',
      },
    });
  });

  it('counts a lead once in the month’s statistics, the first time it is contacted', async () => {
    await service.update('t1', 'l1', 'u1', { status: 'contacted' });
    expect(prisma.chatLead.updateMany).toHaveBeenLastCalledWith({
      where: { id: 'l1', tenantId: 't1', contactedAt: null },
      data: { contactedAt: expect.any(Date) as unknown },
    });
    expect(prisma.chatMonth.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({ leadsContacted: 1 }) as unknown,
      }),
    );

    // Contacted before: the status changes, the count does not
    prisma.chatMonth.upsert.mockClear();
    prisma.chatLead.updateMany
      .mockResolvedValueOnce({ count: 1 })
      .mockResolvedValueOnce({ count: 0 });
    await service.update('t1', 'l1', 'u1', { status: 'contacted' });
    expect(prisma.chatMonth.upsert).not.toHaveBeenCalled();

    // Closed is not contacted
    prisma.chatLead.updateMany.mockClear();
    await service.update('t1', 'l1', 'u1', { status: 'closed' });
    expect(prisma.chatLead.updateMany).toHaveBeenCalledTimes(1);
  });

  it('changes nothing of another shop’s lead (404)', async () => {
    prisma.chatLead.updateMany.mockResolvedValue({ count: 0 });
    await expect(
      service.update('t2', 'l1', 'u1', { status: 'closed' }),
    ).rejects.toMatchObject({ status: 404 });
    expect(prisma.chatLead.findFirst).not.toHaveBeenCalled();
  });

  describe('Confirm booking', () => {
    const outbox = { queue: jest.fn() };
    const booking = new ChatLeadService(
      prisma as unknown as PrismaService,
      outbox as unknown as EmailOutbox,
    );
    const dto = {
      time: 'Torsdag kl. 10',
      note: 'Ta med laddaren',
      emailVisitor: true,
    };

    it('keeps the agreed time, marks it booked, then emails the visitor the shop’s words', async () => {
      await booking.book('t1', 'l1', 'u1', dto);
      expect(prisma.chatLead.findFirst).toHaveBeenNthCalledWith(1, {
        where: { id: 'l1', tenantId: 't1' },
        select: { id: true, email: true, locationId: true },
      });
      expect(prisma.chatLead.updateMany).toHaveBeenNthCalledWith(1, {
        where: { id: 'l1', tenantId: 't1' },
        data: {
          status: 'booked',
          bookedTime: 'Torsdag kl. 10',
          bookedAt: expect.any(Date) as unknown,
          locationId: null,
          statusChangedAt: expect.any(Date) as unknown,
          statusChangedBy: 'u1',
        },
      });
      // A booking is a contact too, counted once
      expect(prisma.chatMonth.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          create: expect.objectContaining({ leadsContacted: 1 }) as unknown,
        }),
      );
      expect(outbox.queue).toHaveBeenCalledWith({
        tenantId: 't1',
        kind: 'chat_booking_confirmed',
        to: 'ada@example.test',
        data: {
          bookedTime: 'Torsdag kl. 10',
          note: 'Ta med laddaren',
          address: null,
        },
        ref: { resourceType: 'chat_lead', resourceId: 'l1' },
      });
    });

    it('books at the lead’s location unless the shop picks another, and sends its address', async () => {
      prisma.chatLead.findFirst.mockResolvedValueOnce({
        id: 'l1',
        email: 'ada@example.test',
        locationId: 'loc1',
      });
      prisma.shopLocation.findFirst.mockResolvedValueOnce(vasastan);
      await booking.book('t1', 'l1', 'u1', dto);
      // The shop may book at any of its own locations, also one not on the website
      expect(prisma.shopLocation.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 'loc1', tenantId: 't1' } }),
      );
      expect(prisma.chatLead.updateMany).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({
          data: expect.objectContaining({ locationId: 'loc1' }) as unknown,
        }),
      );
      expect(outbox.queue).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            address: 'Vasastan\nOdengatan 1\n113 22 Stockholm',
          }) as unknown,
        }),
      );
    });

    it('clears the location with null, and refuses another shop’s (400)', async () => {
      prisma.chatLead.findFirst.mockResolvedValueOnce({
        id: 'l1',
        email: 'ada@example.test',
        locationId: 'loc1',
      });
      await booking.book('t1', 'l1', 'u1', { ...dto, locationId: null });
      expect(prisma.shopLocation.findFirst).not.toHaveBeenCalled();
      expect(prisma.chatLead.updateMany).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({
          data: expect.objectContaining({ locationId: null }) as unknown,
        }),
      );
      jest.clearAllMocks();
      prisma.chatLead.findFirst.mockResolvedValueOnce({
        id: 'l1',
        email: 'ada@example.test',
        locationId: 'loc1',
      });
      prisma.shopLocation.findFirst.mockResolvedValueOnce(null);
      await expect(
        booking.book('t1', 'l1', 'u1', { ...dto, locationId: 'other' }),
      ).rejects.toMatchObject({ status: 400 });
      expect(prisma.chatLead.updateMany).not.toHaveBeenCalled();
      expect(outbox.queue).not.toHaveBeenCalled();
    });

    it('sends nothing when not asked', async () => {
      await booking.book('t1', 'l1', 'u1', { ...dto, emailVisitor: false });
      expect(prisma.chatLead.updateMany).toHaveBeenCalled();
      expect(outbox.queue).not.toHaveBeenCalled();
    });

    it('refuses the email for a lead without an address (400), and books nothing', async () => {
      prisma.chatLead.findFirst.mockResolvedValueOnce({
        id: 'l1',
        email: null,
      });
      await expect(booking.book('t1', 'l1', 'u1', dto)).rejects.toMatchObject({
        status: 400,
      });
      expect(prisma.chatLead.updateMany).not.toHaveBeenCalled();
      expect(outbox.queue).not.toHaveBeenCalled();
    });

    it('refuses another shop’s lead (404) and sends nothing', async () => {
      prisma.chatLead.findFirst.mockResolvedValueOnce(null);
      await expect(booking.book('t2', 'l1', 'u1', dto)).rejects.toMatchObject({
        status: 404,
      });
      expect(prisma.chatLead.updateMany).not.toHaveBeenCalled();
      expect(outbox.queue).not.toHaveBeenCalled();
    });
  });
});
