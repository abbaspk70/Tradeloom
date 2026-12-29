import { BadRequestException } from '@nestjs/common';
import type { EmailOutbox, PrismaService } from '@app/shared';
import { EmailVerificationService } from './email-verification.service';
import type { SignupReviewService } from './signup-review.service';
import { hashToken } from './token-hash';

describe('EmailVerificationService', () => {
  const prisma = {
    user: { findUnique: jest.fn(), update: jest.fn() },
    emailVerificationToken: {
      upsert: jest.fn(),
      findUnique: jest.fn(),
      deleteMany: jest.fn(),
    },
    $transaction: jest.fn(),
  };
  const emails = { queue: jest.fn() };
  const signupReview = { approveOnConfirmedEmail: jest.fn() };
  const service = new EmailVerificationService(
    prisma as unknown as PrismaService,
    emails as unknown as EmailOutbox,
    signupReview as unknown as SignupReviewService,
  );
  const person = {
    id: 'u1',
    tenantId: 't1',
    email: 'owner@example.test',
    firstName: 'Ada',
    language: null,
  };

  beforeEach(() => {
    jest.resetAllMocks();
    prisma.$transaction.mockImplementation(
      (run: (tx: typeof prisma) => Promise<unknown>) => run(prisma),
    );
  });

  describe('sendLink', () => {
    it('stores only the hash, for 7 days, replacing the earlier link, and emails the token', async () => {
      await service.sendLink(person, {
        kind: 'signup_received',
        shopName: 'Fix',
        opensOnConfirm: false,
      });
      const [{ where, create }] = prisma.emailVerificationToken.upsert.mock
        .calls[0] as [
        { where: object; create: { token: string; expiresAt: Date } },
      ];
      expect(where).toEqual({ userId: 'u1' });
      const [job] = emails.queue.mock.calls[0] as [
        { kind: string; to: string; data: { token: string; shopName: string } },
      ];
      expect(job.kind).toBe('signup_received');
      expect(job.to).toBe('owner@example.test');
      expect(job.data.shopName).toBe('Fix');
      expect(create.token).toBe(hashToken(job.data.token));
      expect(create.token).not.toBe(job.data.token);
      const days = (create.expiresAt.getTime() - Date.now()) / 86_400_000;
      expect(Math.round(days)).toBe(7);
    });

    it('tells the owner when confirming opens the shop', async () => {
      await service.sendLink(person, {
        kind: 'signup_received',
        shopName: 'Fix',
        opensOnConfirm: true,
      });
      expect(emails.queue).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ opensOnConfirm: true }) as unknown,
        }),
      );
    });

    it('never fails the caller when the email cannot be queued', async () => {
      emails.queue.mockRejectedValue(new Error('redis down'));
      await expect(
        service.sendLink(person, { kind: 'email_confirm' }),
      ).resolves.toBeUndefined();
    });
  });

  describe('verify', () => {
    const link = (expiresIn: number, isOwner = false) => ({
      id: 'v1',
      userId: 'u1',
      expiresAt: new Date(Date.now() + expiresIn),
      user: { tenantId: 't1', isOwner },
    });

    it('confirms the email and deletes the link, found by its hash', async () => {
      prisma.emailVerificationToken.findUnique.mockResolvedValue(link(60_000));
      prisma.emailVerificationToken.deleteMany.mockResolvedValue({ count: 1 });
      await service.verify({ token: 'plain' });
      expect(prisma.emailVerificationToken.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({ where: { token: hashToken('plain') } }),
      );
      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: 'u1' },
        data: { emailVerifiedAt: expect.any(Date) as unknown },
      });
    });

    it("an owner's confirmation may open the waiting shop; another person's never asks", async () => {
      prisma.emailVerificationToken.deleteMany.mockResolvedValue({ count: 1 });
      prisma.emailVerificationToken.findUnique.mockResolvedValue(
        link(60_000, true),
      );
      signupReview.approveOnConfirmedEmail.mockResolvedValue(true);
      expect(await service.verify({ token: 'plain' })).toEqual({
        message: 'Your email is confirmed and your shop is open',
        shopOpened: true,
      });
      expect(signupReview.approveOnConfirmedEmail).toHaveBeenCalledWith('t1');

      signupReview.approveOnConfirmedEmail.mockResolvedValue(false);
      expect(await service.verify({ token: 'plain' })).toEqual({
        message: 'Your email is confirmed',
      });

      signupReview.approveOnConfirmedEmail.mockClear();
      prisma.emailVerificationToken.findUnique.mockResolvedValue(link(60_000));
      await service.verify({ token: 'plain' });
      expect(signupReview.approveOnConfirmedEmail).not.toHaveBeenCalled();
    });

    it('refuses an unknown or expired link (400)', async () => {
      prisma.emailVerificationToken.findUnique.mockResolvedValueOnce(null);
      await expect(service.verify({ token: 'x' })).rejects.toBeInstanceOf(
        BadRequestException,
      );
      prisma.emailVerificationToken.findUnique.mockResolvedValueOnce(link(-1));
      await expect(service.verify({ token: 'x' })).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(prisma.user.update).not.toHaveBeenCalled();
    });

    it('confirms once when two requests use the link', async () => {
      prisma.emailVerificationToken.findUnique.mockResolvedValue(link(60_000));
      prisma.emailVerificationToken.deleteMany.mockResolvedValue({ count: 0 });
      await expect(service.verify({ token: 'plain' })).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(prisma.user.update).not.toHaveBeenCalled();
    });
  });

  describe('resend', () => {
    const answer = {
      message:
        'If this email has an account to confirm, a new link is on its way',
    };

    it('answers the same for an unknown or confirmed address, sending nothing', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(null);
      expect(await service.resend({ email: 'x@example.test' })).toEqual(answer);
      prisma.user.findUnique.mockResolvedValueOnce({
        ...person,
        emailVerifiedAt: new Date(),
        emailVerificationToken: null,
      });
      expect(await service.resend({ email: person.email })).toEqual(answer);
      expect(emails.queue).not.toHaveBeenCalled();
    });

    it('sends at most one link a minute', async () => {
      prisma.user.findUnique.mockResolvedValueOnce({
        ...person,
        emailVerifiedAt: null,
        emailVerificationToken: { createdAt: new Date(Date.now() - 10_000) },
      });
      expect(await service.resend({ email: person.email })).toEqual(answer);
      expect(emails.queue).not.toHaveBeenCalled();
      prisma.user.findUnique.mockResolvedValueOnce({
        ...person,
        emailVerifiedAt: null,
        emailVerificationToken: { createdAt: new Date(Date.now() - 120_000) },
      });
      expect(await service.resend({ email: person.email })).toEqual(answer);
      expect(emails.queue).toHaveBeenCalledWith(
        expect.objectContaining({ kind: 'email_confirm', to: person.email }),
      );
    });
  });
});
