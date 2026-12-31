import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import type {
  BillingEvents,
  EmailJob,
  EmailOutbox,
  PrismaService,
} from '@app/shared';
import type { AuthService } from './auth.service';
import { TeamService } from './team.service';
import { hashToken } from './token-hash';

type InviteJob = Extract<EmailJob, { kind: 'team_invite' }>;

const invite = {
  id: 'i1',
  tenantId: 't1',
  email: 'sara@example.test',
  firstName: 'Sara',
  lastName: 'B',
  role: 'USER',
  tokenHash: 'hash',
  expiresAt: new Date(Date.now() + 60_000),
  sentAt: new Date(Date.now() - 120_000),
  invitedByUserId: 'u1',
  createdAt: new Date(),
};

describe('TeamService', () => {
  const prisma = {
    user: {
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      deleteMany: jest.fn(),
    },
    teamInvite: {
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      deleteMany: jest.fn(),
    },
    tenant: { findUnique: jest.fn(), updateMany: jest.fn() },
    $transaction: jest.fn(),
  };
  const emails = { queue: jest.fn() };
  const auth = { signIn: jest.fn() };
  const billing = { publish: jest.fn() };
  const service = new TeamService(
    prisma as unknown as PrismaService,
    emails as unknown as EmailOutbox,
    auth as unknown as AuthService,
    billing as unknown as BillingEvents,
  );

  beforeEach(() => {
    jest.resetAllMocks();
    prisma.$transaction.mockImplementation((arg: unknown) =>
      typeof arg === 'function'
        ? (arg as (tx: typeof prisma) => Promise<unknown>)(prisma)
        : Promise.all(arg as Promise<unknown>[]),
    );
    prisma.tenant.findUnique.mockResolvedValue({ name: 'PhoneNeed' });
    // Not a demo
    prisma.tenant.updateMany.mockResolvedValue({ count: 0 });
    prisma.user.findFirst.mockResolvedValue({
      firstName: 'Ali',
      lastName: 'A',
    });
    prisma.teamInvite.create.mockImplementation(({ data }: { data: object }) =>
      Promise.resolve({ ...invite, ...data }),
    );
    prisma.teamInvite.update.mockImplementation(({ data }: { data: object }) =>
      Promise.resolve({ ...invite, ...data }),
    );
  });

  const dto = {
    email: 'sara@example.test',
    firstName: 'Sara',
    lastName: 'B',
    role: 'USER' as const,
  };

  describe('invite', () => {
    it('stores only the hash of the token it emails, for 7 days', async () => {
      prisma.user.findUnique.mockResolvedValue(null);
      prisma.teamInvite.findFirst.mockResolvedValue(null);
      await service.invite('t1', 'u1', dto);

      const [{ data }] = prisma.teamInvite.create.mock.calls[0] as [
        { data: { tokenHash: string; expiresAt: Date; tenantId: string } },
      ];
      const [job] = emails.queue.mock.calls[0] as [InviteJob];
      expect(job).toMatchObject({
        tenantId: 't1',
        kind: 'team_invite',
        to: 'sara@example.test',
        data: {
          shopName: 'PhoneNeed',
          inviterName: 'Ali A',
          firstName: 'Sara',
        },
      });
      expect(data.tenantId).toBe('t1');
      expect(data.tokenHash).toBe(hashToken(job.data.token));
      const days = (data.expiresAt.getTime() - Date.now()) / 86_400_000;
      expect(Math.round(days)).toBe(7);
    });

    it('refuses an address that has an account anywhere, without naming the shop', async () => {
      prisma.user.findUnique.mockResolvedValue({ id: 'other' });
      await expect(service.invite('t1', 'u1', dto)).rejects.toThrow(
        new ConflictException('This email already has a Tradeloom account'),
      );
      expect(prisma.teamInvite.create).not.toHaveBeenCalled();
    });

    it('refuses a second invitation to the same address', async () => {
      prisma.user.findUnique.mockResolvedValue(null);
      prisma.teamInvite.findFirst.mockResolvedValue({ id: 'i1' });
      await expect(service.invite('t1', 'u1', dto)).rejects.toThrow(
        ConflictException,
      );
    });

    it('keeps the invitation when the email cannot be queued', async () => {
      prisma.user.findUnique.mockResolvedValue(null);
      prisma.teamInvite.findFirst.mockResolvedValue(null);
      emails.queue.mockRejectedValue(new Error('redis down'));
      await expect(service.invite('t1', 'u1', dto)).resolves.toMatchObject({
        id: 'i1',
      });
    });
  });

  describe('resend', () => {
    it('gives a new link and expiry, scoped by tenant', async () => {
      prisma.teamInvite.findFirst.mockResolvedValue(invite);
      await service.resend('t1', 'u1', 'i1');
      expect(prisma.teamInvite.findFirst).toHaveBeenCalledWith({
        where: { id: 'i1', tenantId: 't1' },
      });
      const [{ data }] = prisma.teamInvite.update.mock.calls[0] as [
        { data: { tokenHash: string } },
      ];
      const [job] = emails.queue.mock.calls[0] as [InviteJob];
      expect(data.tokenHash).toBe(hashToken(job.data.token));
      expect(data.tokenHash).not.toBe(invite.tokenHash);
    });

    it('waits a minute between emails', async () => {
      prisma.teamInvite.findFirst.mockResolvedValue({
        ...invite,
        sentAt: new Date(),
      });
      await expect(service.resend('t1', 'u1', 'i1')).rejects.toThrow(
        BadRequestException,
      );
      expect(emails.queue).not.toHaveBeenCalled();
    });

    it('does not find another shop’s invitation', async () => {
      prisma.teamInvite.findFirst.mockResolvedValue(null);
      await expect(service.resend('t2', 'u9', 'i1')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('cancel', () => {
    it('deletes only within the tenant', async () => {
      prisma.teamInvite.deleteMany.mockResolvedValue({ count: 0 });
      await expect(service.cancel('t2', 'i1')).rejects.toThrow(
        NotFoundException,
      );
      expect(prisma.teamInvite.deleteMany).toHaveBeenCalledWith({
        where: { id: 'i1', tenantId: 't2' },
      });
    });
  });

  describe('deleteExpired', () => {
    it('deletes every shop’s invitations a week past their expiry', async () => {
      prisma.teamInvite.deleteMany.mockResolvedValue({ count: 2 });
      await expect(
        service.deleteExpired(new Date('2026-12-28T12:00:00Z')),
      ).resolves.toBe(2);
      expect(prisma.teamInvite.deleteMany).toHaveBeenCalledWith({
        where: { expiresAt: { lt: new Date('2026-12-21T12:00:00Z') } },
      });
    });
  });

  describe('accept', () => {
    it('creates the account with the invitation’s role and signs in', async () => {
      prisma.teamInvite.findUnique.mockResolvedValue(invite);
      prisma.teamInvite.deleteMany.mockResolvedValue({ count: 1 });
      prisma.user.create.mockImplementation(({ data }: { data: object }) =>
        Promise.resolve({ id: 'u2', ...data }),
      );
      auth.signIn.mockResolvedValue({ accessToken: 'a' });

      await expect(
        service.accept({ token: 'tok', password: 'secret123' }),
      ).resolves.toEqual({ accessToken: 'a' });
      expect(prisma.teamInvite.findUnique).toHaveBeenCalledWith({
        where: { tokenHash: hashToken('tok') },
      });
      const [{ data }] = prisma.user.create.mock.calls[0] as [
        {
          data: {
            tenantId: string;
            role: string;
            email: string;
            password: string;
          };
        },
      ];
      expect(data).toMatchObject({
        tenantId: 't1',
        role: 'USER',
        email: 'sara@example.test',
        // Accepting signs in: the Team tab and the owner's Shops list show it
        lastLoginAt: expect.any(Date) as unknown,
      });
      expect(data).not.toHaveProperty('isOwner');
      expect(bcrypt.compareSync('secret123', data.password)).toBe(true);
    });

    it('makes a demo’s person its owner, ends the demo and starts the plan after the commit', async () => {
      prisma.teamInvite.findUnique.mockResolvedValue({
        ...invite,
        role: 'TENANT_ADMIN',
      });
      prisma.teamInvite.deleteMany.mockResolvedValue({ count: 1 });
      prisma.tenant.updateMany.mockResolvedValue({ count: 1 });
      prisma.user.create.mockImplementation(({ data }: { data: object }) =>
        Promise.resolve({ id: 'u2', ...data }),
      );
      auth.signIn.mockResolvedValue({ accessToken: 'a' });

      await service.accept({ token: 'tok', password: 'secret123' });
      expect(prisma.tenant.updateMany).toHaveBeenCalledWith({
        where: { id: 't1', demoUntil: { not: null }, users: { none: {} } },
        data: { demoUntil: null },
      });
      expect(prisma.user.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          isOwner: true,
          role: 'TENANT_ADMIN',
        }) as unknown,
      });
      expect(billing.publish).toHaveBeenCalledWith({
        kind: 'tenant_approved',
        tenantId: 't1',
      });
    });

    it('still signs in when the plan’s event cannot be queued', async () => {
      prisma.teamInvite.findUnique.mockResolvedValue(invite);
      prisma.teamInvite.deleteMany.mockResolvedValue({ count: 1 });
      prisma.tenant.updateMany.mockResolvedValue({ count: 1 });
      prisma.user.create.mockResolvedValue({ id: 'u2', tenantId: 't1' });
      billing.publish.mockRejectedValue(new Error('redis down'));
      auth.signIn.mockResolvedValue({ accessToken: 'a' });
      await expect(
        service.accept({ token: 'tok', password: 'secret123' }),
      ).resolves.toEqual({ accessToken: 'a' });
    });

    it('creates one account when two requests use the link', async () => {
      prisma.teamInvite.findUnique.mockResolvedValue(invite);
      prisma.teamInvite.deleteMany.mockResolvedValue({ count: 0 });
      await expect(
        service.accept({ token: 'tok', password: 'secret123' }),
      ).rejects.toThrow(BadRequestException);
      expect(prisma.user.create).not.toHaveBeenCalled();
      expect(billing.publish).not.toHaveBeenCalled();
    });

    it('refuses an unknown or expired link', async () => {
      prisma.teamInvite.findUnique.mockResolvedValue(null);
      await expect(
        service.accept({ token: 'x', password: 'secret123' }),
      ).rejects.toThrow('This invitation is no longer valid');
      prisma.teamInvite.findUnique.mockResolvedValue({
        ...invite,
        expiresAt: new Date(Date.now() - 1),
      });
      await expect(
        service.accept({ token: 'x', password: 'secret123' }),
      ).rejects.toThrow(/expired/);
    });

    it('answers 409 when the address got an account meanwhile', async () => {
      prisma.teamInvite.findUnique.mockResolvedValue(invite);
      prisma.teamInvite.deleteMany.mockResolvedValue({ count: 1 });
      prisma.user.create.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('unique', {
          code: 'P2002',
          clientVersion: 'x',
        }),
      );
      await expect(
        service.accept({ token: 'tok', password: 'secret123' }),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('changeRole and remove', () => {
    it('never demotes or removes the owner', async () => {
      prisma.user.findFirst.mockResolvedValue({ id: 'u1', isOwner: true });
      await expect(
        service.changeRole('t1', 'u3', 'u1', { role: 'USER' }),
      ).rejects.toThrow('The owner is always an admin');
      await expect(service.remove('t1', 'u3', 'u1')).rejects.toThrow(
        'The owner cannot be removed',
      );
      expect(prisma.user.update).not.toHaveBeenCalled();
      expect(prisma.user.deleteMany).not.toHaveBeenCalled();
    });

    it('does not find another shop’s member', async () => {
      prisma.user.findFirst.mockResolvedValue(null);
      await expect(
        service.changeRole('t2', 'u9', 'u2', { role: 'TENANT_ADMIN' }),
      ).rejects.toThrow(NotFoundException);
      await expect(service.remove('t2', 'u9', 'u2')).rejects.toThrow(
        NotFoundException,
      );
      expect(prisma.user.findFirst).toHaveBeenCalledWith({
        where: { id: 'u2', tenantId: 't2' },
        select: { id: true, isOwner: true },
      });
    });

    it('refuses removing yourself', async () => {
      prisma.user.findFirst.mockResolvedValue({ id: 'u2', isOwner: false });
      await expect(service.remove('t1', 'u2', 'u2')).rejects.toThrow(
        BadRequestException,
      );
    });

    it('removes a member within the tenant', async () => {
      prisma.user.findFirst.mockResolvedValue({ id: 'u2', isOwner: false });
      prisma.user.deleteMany.mockResolvedValue({ count: 1 });
      await expect(service.remove('t1', 'u1', 'u2')).resolves.toEqual({
        success: true,
      });
      expect(prisma.user.deleteMany).toHaveBeenCalledWith({
        where: { id: 'u2', tenantId: 't1' },
      });
    });
  });
});
