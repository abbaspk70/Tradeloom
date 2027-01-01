import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import type { BillingEvents, PrismaService } from '@app/shared';
import { DemoService } from './demo.service';
import type { TeamService } from './team.service';

const now = new Date('2026-12-31T10:00:00Z');

const row = (overrides: object = {}) => ({
  id: 't9',
  name: 'example.se',
  domain: 'https://www.example.se',
  createdAt: now,
  demoUntil: new Date('2027-01-30T10:00:00Z'),
  teamInvites: [],
  ...overrides,
});

describe('DemoService', () => {
  const prisma = {
    tenant: {
      count: jest.fn(),
      findMany: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      updateMany: jest.fn(),
    },
    plan: { findUnique: jest.fn(), findFirst: jest.fn() },
    teamInvite: { deleteMany: jest.fn() },
  };
  const team = { invite: jest.fn() };
  const billing = { publish: jest.fn() };
  const service = new DemoService(
    prisma as unknown as PrismaService,
    team as unknown as TeamService,
    billing as unknown as BillingEvents,
  );

  beforeEach(() => {
    jest.resetAllMocks();
    prisma.tenant.count.mockResolvedValue(0);
    prisma.tenant.findMany.mockResolvedValue([]);
    prisma.plan.findUnique.mockResolvedValue({
      features: ['chat'],
      monthlyMessages: 50,
    });
    prisma.tenant.create.mockImplementation(
      ({ data }: { data: { name: string; domain: string } }) =>
        Promise.resolve(row({ name: data.name, domain: data.domain })),
    );
  });

  describe('create', () => {
    it('makes an approved shop on the Demo plan for 30 days, named after the site', async () => {
      prisma.tenant.findMany.mockResolvedValue([{ slug: 'example-se' }]);
      const demo = await service.create(
        { website: 'https://www.example.se/om-oss' },
        now,
      );
      expect(prisma.tenant.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: {
            name: 'example.se',
            slug: 'example-se-2',
            domain: 'https://www.example.se',
            approval: 'approved',
            reviewedAt: now,
            demoUntil: new Date('2027-01-30T10:00:00Z'),
            features: ['chat'],
            chatMessages: 50,
          },
        }),
      );
      expect(billing.publish).toHaveBeenCalledWith({
        kind: 'demo_created',
        tenantId: 't9',
      });
      expect(demo).toEqual({
        tenantId: 't9',
        name: 'example.se',
        website: 'https://www.example.se',
        createdAt: now.toISOString(),
        demoUntil: '2027-01-30T10:00:00.000Z',
        handOver: null,
      });
    });

    it('keeps a typed name', async () => {
      await service.create(
        { website: 'https://example.se', name: ' Exempel AB ' },
        now,
      );
      expect(prisma.tenant.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            name: 'Exempel AB',
            slug: 'exempel-ab',
          }) as unknown,
        }),
      );
    });

    it('refuses a 21st demo', async () => {
      prisma.tenant.count.mockResolvedValue(20);
      await expect(
        service.create({ website: 'https://example.se' }, now),
      ).rejects.toThrow(ConflictException);
      expect(prisma.tenant.count).toHaveBeenCalledWith({
        where: { demoUntil: { not: null } },
      });
      expect(prisma.tenant.create).not.toHaveBeenCalled();
    });

    it('refuses without the Demo plan', async () => {
      prisma.plan.findUnique.mockResolvedValue(null);
      await expect(
        service.create({ website: 'https://example.se' }, now),
      ).rejects.toThrow(ConflictException);
    });

    it('keeps the demo when the billing event is lost', async () => {
      billing.publish.mockRejectedValue(new Error('redis down'));
      await expect(
        service.create({ website: 'https://example.se' }, now),
      ).resolves.toMatchObject({ tenantId: 't9' });
    });
  });

  describe('handOver', () => {
    const dto = {
      email: 'anna@example.test',
      firstName: 'Anna',
      lastName: 'S',
      plan: 'chat',
    };

    it('replaces an open invitation and invites the owner as an admin with the plan', async () => {
      prisma.tenant.findFirst.mockResolvedValue(row());
      prisma.plan.findFirst.mockResolvedValue({ key: 'chat' });
      team.invite.mockResolvedValue({ id: 'i1' });
      prisma.tenant.count.mockResolvedValue(1);
      await service.handOver('t9', 'op1', dto);
      expect(prisma.tenant.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 't9', demoUntil: { not: null } },
        }),
      );
      expect(prisma.plan.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: { key: 'chat', offered: true } }),
      );
      expect(prisma.teamInvite.deleteMany).toHaveBeenCalledWith({
        where: { tenantId: 't9' },
      });
      expect(team.invite).toHaveBeenCalledWith('t9', 'op1', {
        email: 'anna@example.test',
        firstName: 'Anna',
        lastName: 'S',
        role: 'TENANT_ADMIN',
      });
      expect(billing.publish).toHaveBeenCalledWith({
        kind: 'demo_plan_chosen',
        tenantId: 't9',
        plan: 'chat',
      });
    });

    it('takes its invitation back when an earlier hand-over was accepted meanwhile', async () => {
      prisma.tenant.findFirst.mockResolvedValue(row());
      prisma.plan.findFirst.mockResolvedValue({ key: 'chat' });
      team.invite.mockResolvedValue({ id: 'i2' });
      prisma.tenant.count.mockResolvedValue(0);
      await expect(service.handOver('t9', 'op1', dto)).rejects.toThrow(
        NotFoundException,
      );
      expect(prisma.teamInvite.deleteMany).toHaveBeenLastCalledWith({
        where: { id: 'i2', tenantId: 't9' },
      });
      expect(billing.publish).not.toHaveBeenCalled();
    });

    it('refuses a shop that is not a demo', async () => {
      prisma.tenant.findFirst.mockResolvedValue(null);
      await expect(service.handOver('t1', 'op1', dto)).rejects.toThrow(
        NotFoundException,
      );
      expect(team.invite).not.toHaveBeenCalled();
    });

    it('refuses a plan that is not offered', async () => {
      prisma.tenant.findFirst.mockResolvedValue(row());
      prisma.plan.findFirst.mockResolvedValue(null);
      await expect(
        service.handOver('t9', 'op1', { ...dto, plan: 'demo' }),
      ).rejects.toThrow(BadRequestException);
      expect(prisma.teamInvite.deleteMany).not.toHaveBeenCalled();
    });
  });

  it('lists demos with their open hand-over', async () => {
    const expiresAt = new Date('2027-01-07T10:00:00Z');
    prisma.tenant.findMany.mockResolvedValue([
      row({ teamInvites: [{ email: 'anna@example.test', expiresAt }] }),
    ]);
    const [demo] = await service.list();
    expect(demo.handOver).toEqual({
      email: 'anna@example.test',
      expiresAt: expiresAt.toISOString(),
    });
    expect(prisma.tenant.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { demoUntil: { not: null } } }),
    );
  });

  describe('extend', () => {
    it('keeps the demo 30 days from now, only while it is a demo', async () => {
      prisma.tenant.findFirst.mockResolvedValue(row());
      const later = new Date('2027-01-20T10:00:00Z');
      await service.extend('t9', later);
      expect(prisma.tenant.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 't9', demoUntil: { not: null } },
        }),
      );
      expect(prisma.tenant.updateMany).toHaveBeenCalledWith({
        where: { id: 't9', demoUntil: { not: null } },
        data: { demoUntil: new Date('2027-02-19T10:00:00Z') },
      });
    });

    it('never shortens a demo, so pressing it twice gives no more', async () => {
      prisma.tenant.findFirst.mockResolvedValue(row());
      // Made at `now`, already 30 days from `now`
      await service.extend('t9', now);
      expect(prisma.tenant.updateMany).not.toHaveBeenCalled();
    });

    it('refuses a shop that is not a demo', async () => {
      prisma.tenant.findFirst.mockResolvedValue(null);
      await expect(service.extend('t1', now)).rejects.toThrow(
        NotFoundException,
      );
      expect(prisma.tenant.updateMany).not.toHaveBeenCalled();
    });
  });
});
