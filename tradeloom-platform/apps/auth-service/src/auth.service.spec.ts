import { JwtService } from '@nestjs/jwt';
import type { ConfigService } from '@nestjs/config';
import { RpcException } from '@nestjs/microservices';
import * as bcrypt from 'bcryptjs';
import type {
  BillingEvents,
  EmailJob,
  EmailOutbox,
  JwtPayload,
  PrismaService,
} from '@app/shared';
import { AuthService } from './auth.service';
import type { SignupReviewService } from './signup-review.service';
import type { EmailVerificationService } from './email-verification.service';
import { hashToken } from './token-hash';

const SECRET = 'spec-secret-at-least-32-characters-long';
const PASSWORD = 'Passw0rd!long';
const passwordHash = bcrypt.hashSync(PASSWORD, 4);

const approvedShop = {
  isActive: true,
  approval: 'approved',
  features: ['catalog', 'trade_in'],
};

const user = {
  id: 'u1',
  email: 'owner@example.test',
  password: passwordHash,
  firstName: 'Ada',
  lastName: 'L',
  tenantId: 't1',
  role: 'TENANT_ADMIN',
  isActive: true,
  // What validateToken selects with the user
  tenant: approvedShop,
};

/** The RPC status a call was refused with (RpcException `{ status, message }`). */
async function refusal(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    if (error instanceof RpcException) {
      return error.getError() as { status: number; message: string };
    }
    throw error;
  }
  throw new Error('expected a refusal');
}

describe('AuthService', () => {
  const prisma = {
    user: {
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    tenant: { findUnique: jest.fn(), findMany: jest.fn(), create: jest.fn() },
    plan: { findFirst: jest.fn() },
    refreshToken: {
      findUnique: jest.fn(),
      create: jest.fn(),
      deleteMany: jest.fn(),
    },
    passwordResetToken: {
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      updateMany: jest.fn(),
    },
    $transaction: jest.fn(),
  };
  const jwt = new JwtService({
    secret: SECRET,
    signOptions: { expiresIn: 900 },
  });
  const emails = { queue: jest.fn() };
  const config = { get: jest.fn() };
  const signupReview = { alertReviewers: jest.fn(), approvesByHand: jest.fn() };
  const billing = { publish: jest.fn() };
  const verification = { sendLink: jest.fn() };
  const service = new AuthService(
    prisma as unknown as PrismaService,
    jwt,
    config as unknown as ConfigService,
    emails as unknown as EmailOutbox,
    signupReview as unknown as SignupReviewService,
    billing as unknown as BillingEvents,
    verification as unknown as EmailVerificationService,
  );

  beforeEach(() => {
    jest.resetAllMocks();
    // Both forms: an array of queries, or a callback given the client as `tx`
    prisma.$transaction.mockImplementation((arg: unknown) =>
      typeof arg === 'function'
        ? (arg as (tx: typeof prisma) => Promise<unknown>)(prisma)
        : Promise.all(arg as Promise<unknown>[]),
    );
    prisma.refreshToken.create.mockResolvedValue({});
    // signIn reads whether the shop may sign in
    prisma.tenant.findUnique.mockResolvedValue(approvedShop);
    signupReview.approvesByHand.mockResolvedValue(true);
  });

  describe('login', () => {
    it('issues tokens whose payload carries the tenant and the shared role value', async () => {
      prisma.user.findFirst.mockResolvedValue(user);
      const tokens = await service.login({
        email: user.email,
        password: PASSWORD,
      });
      const payload = jwt.verify<JwtPayload>(tokens.accessToken);
      expect(payload).toMatchObject({
        sub: 'u1',
        tenantId: 't1',
        role: 'tenant_admin',
      });
      expect(tokens.expiresIn).toBe(900);
      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: 'u1' },
        data: { lastLoginAt: expect.any(Date) as unknown },
      });
      // Only the hash of the refresh token is stored
      expect(prisma.refreshToken.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          token: hashToken(tokens.refreshToken),
          userId: 'u1',
        }) as unknown,
      });
    });

    it('answers a wrong password and an unknown e-mail alike', async () => {
      prisma.user.findFirst.mockResolvedValueOnce(user);
      const wrong = await refusal(
        service.login({ email: user.email, password: 'nope' }),
      );
      prisma.user.findFirst.mockResolvedValueOnce(null);
      const unknown = await refusal(
        service.login({ email: 'nobody@example.test', password: 'nope' }),
      );
      expect(wrong).toMatchObject({
        status: 401,
        message: 'Invalid credentials',
      });
      expect(unknown).toEqual(wrong);
    });

    it('spends a password check on an unknown e-mail too, so the time does not tell', async () => {
      prisma.user.findFirst.mockResolvedValue(null);
      const started = performance.now();
      await refusal(
        service.login({ email: 'nobody@example.test', password: 'nope' }),
      );
      // A cost-10 bcrypt comparison; returning at once took well under 1 ms
      expect(performance.now() - started).toBeGreaterThan(20);
    });

    it('refuses a deactivated account only after a correct password', async () => {
      prisma.user.findFirst.mockResolvedValue({ ...user, isActive: false });
      expect(
        await refusal(service.login({ email: user.email, password: 'nope' })),
      ).toMatchObject({ status: 401, message: 'Invalid credentials' });
      expect(
        await refusal(service.login({ email: user.email, password: PASSWORD })),
      ).toMatchObject({ status: 401, message: 'User account is deactivated' });
    });
  });

  describe('a shop that may not sign in', () => {
    it('gets no session while waiting for approval, rejected or deactivated (403)', async () => {
      prisma.user.findFirst.mockResolvedValue(user);
      for (const shop of [
        { isActive: true, approval: 'pending' },
        { isActive: true, approval: 'rejected' },
        { isActive: false, approval: 'approved' },
      ]) {
        prisma.tenant.findUnique.mockResolvedValueOnce(shop);
        const refused = await refusal(
          service.login({ email: user.email, password: PASSWORD }),
        );
        expect(refused.status).toBe(403);
      }
      expect(prisma.refreshToken.create).not.toHaveBeenCalled();
    });

    it('tells a waiting owner to confirm the email when that opens the shop', async () => {
      const owner = { ...user, isOwner: true, emailVerifiedAt: null };
      prisma.user.findFirst.mockResolvedValue(owner);
      prisma.tenant.findUnique.mockResolvedValue({
        isActive: true,
        approval: 'pending',
      });
      const login = () =>
        refusal(service.login({ email: user.email, password: PASSWORD }));
      expect(await login()).toMatchObject({
        status: 403,
        message:
          'Your account is waiting for approval. You get an email once it is approved.',
      });
      signupReview.approvesByHand.mockResolvedValue(false);
      expect(await login()).toMatchObject({
        status: 403,
        message:
          'Confirm your email first: your shop opens with the link we emailed you.',
      });
      // Confirmed already (before approval by hand was switched off): the operator decides
      prisma.user.findFirst.mockResolvedValue({
        ...owner,
        emailVerifiedAt: new Date(),
      });
      expect((await login()).message).toMatch(/waiting for approval/);
    });

    it('loses its access tokens at once', async () => {
      const token = jwt.sign({
        sub: 'u1',
        email: user.email,
        tenantId: 't1',
        role: 'tenant_admin',
      });
      prisma.user.findUnique.mockResolvedValue({
        ...user,
        tenant: { isActive: true, approval: 'pending' },
      });
      expect(await service.validateToken(token)).toBeNull();
    });
  });

  describe('validateToken', () => {
    const tokenFor = (role = 'tenant_admin') =>
      jwt.sign({ sub: 'u1', email: user.email, tenantId: 't1', role });

    it('answers with the role the user has now, not the one in the token', async () => {
      prisma.user.findUnique.mockResolvedValue({ ...user, role: 'USER' });
      const payload = await service.validateToken(tokenFor());
      expect(payload).toMatchObject({
        sub: 'u1',
        tenantId: 't1',
        role: 'user',
      });
    });

    it('passes on what the shop’s plan gives', async () => {
      prisma.user.findUnique.mockResolvedValue(user);
      const payload = await service.validateToken(tokenFor());
      expect(payload?.features).toEqual(['catalog', 'trade_in']);
    });

    it('refuses a removed or deactivated user at once', async () => {
      prisma.user.findUnique.mockResolvedValue(null);
      expect(await service.validateToken(tokenFor())).toBeNull();
      prisma.user.findUnique.mockResolvedValue({ ...user, isActive: false });
      expect(await service.validateToken(tokenFor())).toBeNull();
    });

    it('refuses a token whose tenant is not the user’s', async () => {
      prisma.user.findUnique.mockResolvedValue({ ...user, tenantId: 't2' });
      expect(await service.validateToken(tokenFor())).toBeNull();
    });

    it('refuses a bad signature without reading the user', async () => {
      const forged = new JwtService({
        secret: 'another-secret-32-characters-long!!',
      }).sign({ sub: 'u1', tenantId: 't1', role: 'tenant_admin' });
      expect(await service.validateToken(forged)).toBeNull();
      expect(prisma.user.findUnique).not.toHaveBeenCalled();
    });
  });

  describe('refreshToken', () => {
    const stored = (overrides = {}) => ({
      id: 'r1',
      expiresAt: new Date(Date.now() + 60_000),
      user,
      ...overrides,
    });

    it('looks the token up by its hash and rotates it', async () => {
      prisma.refreshToken.findUnique.mockResolvedValue(stored());
      prisma.refreshToken.deleteMany.mockResolvedValue({ count: 1 });
      const tokens = await service.refreshToken('plain-token');
      expect(prisma.refreshToken.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({ where: { token: hashToken('plain-token') } }),
      );
      expect(prisma.refreshToken.deleteMany).toHaveBeenCalledWith({
        where: { id: 'r1' },
      });
      expect(tokens.refreshToken).not.toBe('plain-token');
    });

    it('gives new tokens to only one of two requests with the same token', async () => {
      prisma.refreshToken.findUnique.mockResolvedValue(stored());
      // The other request deleted it between the read and the delete
      prisma.refreshToken.deleteMany.mockResolvedValue({ count: 0 });
      expect(await refusal(service.refreshToken('plain-token'))).toMatchObject({
        status: 401,
        message: 'Invalid refresh token',
      });
      expect(prisma.refreshToken.create).not.toHaveBeenCalled();
    });

    it('refuses an unknown or expired token, and deletes the expired one', async () => {
      prisma.refreshToken.findUnique.mockResolvedValueOnce(null);
      expect((await refusal(service.refreshToken('x'))).status).toBe(401);
      prisma.refreshToken.findUnique.mockResolvedValueOnce(
        stored({ expiresAt: new Date(Date.now() - 1) }),
      );
      expect(await refusal(service.refreshToken('x'))).toMatchObject({
        status: 401,
        message: 'Refresh token expired',
      });
      expect(prisma.refreshToken.deleteMany).toHaveBeenCalledWith({
        where: { id: 'r1' },
      });
    });

    it('refuses a deactivated account', async () => {
      prisma.refreshToken.findUnique.mockResolvedValue(
        stored({ user: { ...user, isActive: false } }),
      );
      expect((await refusal(service.refreshToken('x'))).status).toBe(401);
      expect(prisma.refreshToken.deleteMany).not.toHaveBeenCalled();
    });
  });

  describe('forgotPassword', () => {
    const message =
      'If an account exists with this email, a reset link will be sent';

    it('says the same whether or not the account exists, and returns no token', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(null);
      expect(
        await service.forgotPassword({ email: 'nobody@example.test' }),
      ).toEqual({ message });
      prisma.user.findUnique.mockResolvedValueOnce(user);
      expect(await service.forgotPassword({ email: user.email })).toEqual({
        message,
      });
    });

    it('stores only the hash of a new token valid for an hour, voiding older ones', async () => {
      prisma.user.findUnique.mockResolvedValue(user);
      await service.forgotPassword({ email: user.email });
      expect(prisma.passwordResetToken.updateMany).toHaveBeenCalledWith({
        where: { userId: 'u1', used: false },
        data: { used: true },
      });
      const [{ data }] = prisma.passwordResetToken.create.mock.calls[0] as [
        { data: { token: string; expiresAt: Date } },
      ];
      expect(data.token).toMatch(/^[0-9a-f]{64}$/);
      const minutes = (data.expiresAt.getTime() - Date.now()) / 60_000;
      expect(minutes).toBeGreaterThan(59);
      expect(minutes).toBeLessThanOrEqual(60);
    });

    it('emails the owner the token whose hash it stored', async () => {
      prisma.user.findUnique.mockResolvedValue(user);
      await service.forgotPassword({ email: user.email });
      const [job] = emails.queue.mock.calls[0] as [EmailJob];
      expect(job).toMatchObject({
        tenantId: 't1',
        kind: 'password_reset',
        to: user.email,
        ref: { resourceType: 'user', resourceId: 'u1' },
      });
      const { token } = job.data as { token: string };
      const [{ data }] = prisma.passwordResetToken.create.mock.calls[0] as [
        { data: { token: string } },
      ];
      expect(hashToken(token)).toBe(data.token);
    });

    it('sends nothing for an unknown address', async () => {
      prisma.user.findUnique.mockResolvedValue(null);
      await service.forgotPassword({ email: 'nobody@example.test' });
      expect(emails.queue).not.toHaveBeenCalled();
    });

    it('sends at most one email a minute per account, answering the same', async () => {
      prisma.user.findUnique.mockResolvedValue(user);
      prisma.passwordResetToken.findFirst.mockResolvedValue({ id: 'recent' });
      expect(await service.forgotPassword({ email: user.email })).toEqual({
        message,
      });
      expect(prisma.passwordResetToken.create).not.toHaveBeenCalled();
      expect(emails.queue).not.toHaveBeenCalled();
      const [{ where }] = prisma.passwordResetToken.findFirst.mock.calls[0] as [
        { where: { userId: string; createdAt: { gt: Date } } },
      ];
      expect(where.userId).toBe('u1');
      expect(Date.now() - where.createdAt.gt.getTime()).toBeGreaterThanOrEqual(
        59_000,
      );
    });

    it('answers the same when the email cannot be queued', async () => {
      prisma.user.findUnique.mockResolvedValue(user);
      emails.queue.mockRejectedValue(new Error('Redis down'));
      expect(await service.forgotPassword({ email: user.email })).toEqual({
        message,
      });
    });
  });

  describe('resetPassword', () => {
    const stored = (overrides = {}) => ({
      id: 'p1',
      userId: 'u1',
      used: false,
      expiresAt: new Date(Date.now() + 60_000),
      user,
      ...overrides,
    });
    const dto = { token: 'plain-reset', newPassword: 'N3w-Passw0rd!long' };

    it('sets the password, uses the token and ends every session', async () => {
      prisma.passwordResetToken.findUnique.mockResolvedValue(stored());
      prisma.passwordResetToken.updateMany.mockResolvedValue({ count: 1 });
      await service.resetPassword(dto);
      expect(prisma.passwordResetToken.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({ where: { token: hashToken('plain-reset') } }),
      );
      expect(prisma.passwordResetToken.updateMany).toHaveBeenCalledWith({
        where: { id: 'p1', used: false },
        data: { used: true },
      });
      const [{ data }] = prisma.user.update.mock.calls[0] as [
        { data: { password: string } },
      ];
      expect(bcrypt.compareSync(dto.newPassword, data.password)).toBe(true);
      // The link came by email: the address counts as confirmed
      expect(prisma.user.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            emailVerifiedAt: expect.any(Date) as unknown,
          }) as unknown,
        }),
      );
      expect(prisma.refreshToken.deleteMany).toHaveBeenCalledWith({
        where: { userId: 'u1' },
      });
    });

    it('sets no password when another request used the token first', async () => {
      prisma.passwordResetToken.findUnique.mockResolvedValue(stored());
      prisma.passwordResetToken.updateMany.mockResolvedValue({ count: 0 });
      expect(await refusal(service.resetPassword(dto))).toMatchObject({
        status: 400,
        message: 'Reset token has already been used',
      });
      expect(prisma.user.update).not.toHaveBeenCalled();
    });

    it('refuses an unknown, used or expired token', async () => {
      prisma.passwordResetToken.findUnique.mockResolvedValueOnce(null);
      expect((await refusal(service.resetPassword(dto))).status).toBe(400);
      prisma.passwordResetToken.findUnique.mockResolvedValueOnce(
        stored({ used: true }),
      );
      expect((await refusal(service.resetPassword(dto))).status).toBe(400);
      prisma.passwordResetToken.findUnique.mockResolvedValueOnce(
        stored({ expiresAt: new Date(Date.now() - 1) }),
      );
      expect(await refusal(service.resetPassword(dto))).toMatchObject({
        status: 400,
        message: 'Reset token has expired',
      });
      expect(prisma.user.update).not.toHaveBeenCalled();
    });
  });

  describe('changePassword', () => {
    const dto = { currentPassword: PASSWORD, newPassword: 'N3w-Passw0rd!long' };

    it('needs the current password', async () => {
      prisma.user.findUnique.mockResolvedValue(user);
      expect(
        await refusal(
          service.changePassword('u1', { ...dto, currentPassword: 'nope' }),
        ),
      ).toMatchObject({
        status: 401,
        message: 'Current password is incorrect',
      });
      expect(prisma.user.update).not.toHaveBeenCalled();
    });

    it('sets the password and ends every session in one transaction', async () => {
      prisma.user.findUnique.mockResolvedValue(user);
      await service.changePassword('u1', dto);
      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(prisma.user.update).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 'u1' } }),
      );
      expect(prisma.refreshToken.deleteMany).toHaveBeenCalledWith({
        where: { userId: 'u1' },
      });
    });
  });

  describe('updateProfile', () => {
    it('makes a changed email unconfirmed and sends its confirm link', async () => {
      prisma.user.findUnique
        .mockResolvedValueOnce(user)
        .mockResolvedValueOnce(null);
      prisma.user.update.mockImplementation(({ data }: { data: object }) =>
        Promise.resolve({ ...user, ...data }),
      );
      await service.updateProfile('u1', {
        firstName: undefined,
        lastName: undefined,
        email: 'new@example.test',
      });
      expect(prisma.user.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: { email: 'new@example.test', emailVerifiedAt: null },
        }),
      );
      expect(verification.sendLink).toHaveBeenCalledWith(
        expect.objectContaining({ email: 'new@example.test' }),
        { kind: 'email_confirm' },
      );
    });

    it('keeps the confirmation when the email stays', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(user);
      prisma.user.update.mockResolvedValue(user);
      await service.updateProfile('u1', {
        firstName: 'Ada',
        lastName: undefined,
        email: user.email,
      });
      expect(prisma.user.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: { firstName: 'Ada', email: user.email },
        }),
      );
      expect(verification.sendLink).not.toHaveBeenCalled();
    });

    it('saves the dashboard language, and null to follow the browser', async () => {
      const unchanged = {
        firstName: undefined,
        lastName: undefined,
        email: undefined,
      };
      prisma.user.findUnique.mockResolvedValue(user);
      prisma.user.update.mockResolvedValue(user);
      await service.updateProfile('u1', { ...unchanged, language: 'sv' });
      expect(prisma.user.update).toHaveBeenLastCalledWith(
        expect.objectContaining({ data: { language: 'sv' } }),
      );
      await service.updateProfile('u1', { ...unchanged, language: null });
      expect(prisma.user.update).toHaveBeenLastCalledWith(
        expect.objectContaining({ data: { language: null } }),
      );
    });
  });

  describe('signup', () => {
    const dto = {
      email: 'new@example.test',
      password: PASSWORD,
      firstName: 'N',
      lastName: 'U',
      companyName: 'Shop',
      companySlug: 'shop',
    };
    const tradeloom = {
      key: 'tradeloom',
      name: 'Tradeloom',
      features: ['chat', 'catalog', 'store_sync', 'trade_in'],
      monthlyMessages: 5000,
    };
    const chat = {
      key: 'chat',
      name: 'Chat',
      features: ['chat'],
      monthlyMessages: 1000,
    };
    beforeEach(() => {
      prisma.plan.findFirst.mockImplementation(
        ({ where }: { where: { key: string } }) =>
          Promise.resolve(
            [tradeloom, chat].find((plan) => plan.key === where.key) ?? null,
          ),
      );
      billing.publish.mockResolvedValue(undefined);
    });

    it('refuses a taken e-mail or company slug', async () => {
      prisma.user.findFirst.mockResolvedValueOnce(user);
      expect((await refusal(service.signup(dto))).status).toBe(409);
      prisma.user.findFirst.mockResolvedValueOnce(null);
      prisma.tenant.findUnique.mockResolvedValueOnce({ id: 't9' });
      expect((await refusal(service.signup(dto))).status).toBe(409);
      expect(prisma.tenant.create).not.toHaveBeenCalled();
    });

    it('without a slug, makes the address from the name and numbers a taken one', async () => {
      const { companySlug: _asked, ...withoutSlug } = dto;
      expect(_asked).toBe('shop');
      prisma.user.findFirst.mockResolvedValue(null);
      prisma.tenant.findMany.mockResolvedValueOnce([
        { slug: 'mobilfix-goteborg' },
        { slug: 'mobilfix-goteborg-2' },
      ]);
      prisma.tenant.create.mockResolvedValue({ id: 't3', name: 'x' });
      prisma.user.create.mockResolvedValue({ ...user, id: 'u3' });
      await service.signup({
        ...withoutSlug,
        companyName: 'Mobilfix Göteborg',
      });
      expect(prisma.tenant.findMany).toHaveBeenCalledWith({
        where: { slug: { startsWith: 'mobilfix-goteborg' } },
        select: { slug: true },
      });
      expect(prisma.tenant.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          name: 'Mobilfix Göteborg',
          slug: 'mobilfix-goteborg-3',
        }) as unknown,
      });
    });

    it('creates a shop waiting for approval: no session, the super admins told', async () => {
      prisma.user.findFirst.mockResolvedValue(null);
      prisma.tenant.findUnique.mockResolvedValueOnce(null);
      prisma.tenant.create.mockResolvedValue({ id: 't2', name: 'Shop' });
      prisma.user.create.mockImplementation(({ data }: { data: object }) =>
        Promise.resolve({ ...user, ...data, id: 'u2' }),
      );
      const result = await service.signup(dto);
      expect(result).toEqual({ status: 'pending', waitsFor: 'approval' });
      expect(prisma.tenant.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          approval: 'pending',
          reviewedAt: null,
          // No plan asked for: Tradeloom, every feature (as before plans were asked)
          features: ['chat', 'catalog', 'store_sync', 'trade_in'],
          chatMessages: 5000,
        }) as unknown,
      });
      expect(prisma.plan.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: { key: 'tradeloom', offered: true } }),
      );
      expect(prisma.refreshToken.create).not.toHaveBeenCalled();
      expect(signupReview.alertReviewers).toHaveBeenCalledWith(
        { id: 't2', name: 'Shop' },
        'Tradeloom',
        expect.objectContaining({ id: 'u2', email: dto.email }),
        false,
      );
      // The owner hears the signup arrived, with the confirm link (onboarding.md OB1)
      expect(verification.sendLink).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'u2', email: dto.email }),
        { kind: 'signup_received', shopName: 'Shop', opensOnConfirm: false },
      );
      // billing-service makes its subscription; approval comes later
      expect(billing.publish).toHaveBeenCalledTimes(1);
      expect(billing.publish).toHaveBeenCalledWith({
        kind: 'tenant_signed_up',
        tenantId: 't2',
        plan: 'tradeloom',
      });
    });

    it('waits for the confirmed email instead when signups are not approved by hand', async () => {
      signupReview.approvesByHand.mockResolvedValue(false);
      prisma.user.findFirst.mockResolvedValue(null);
      prisma.tenant.findUnique.mockResolvedValueOnce(null);
      prisma.tenant.create.mockResolvedValue({ id: 't5', name: 'Shop' });
      prisma.user.create.mockImplementation(({ data }: { data: object }) =>
        Promise.resolve({ ...user, ...data, id: 'u5' }),
      );
      expect(await service.signup(dto)).toEqual({
        status: 'pending',
        waitsFor: 'email',
      });
      // Still waiting: confirming the email opens it (signup-approval.md)
      expect(prisma.tenant.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ approval: 'pending' }) as unknown,
      });
      expect(prisma.refreshToken.create).not.toHaveBeenCalled();
      expect(verification.sendLink).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'u5' }),
        { kind: 'signup_received', shopName: 'Shop', opensOnConfirm: true },
      );
      expect(signupReview.alertReviewers).toHaveBeenCalledWith(
        { id: 't5', name: 'Shop' },
        'Tradeloom',
        expect.objectContaining({ id: 'u5' }),
        true,
      );
    });

    it('refuses a plan the Plans screen does not offer (400)', async () => {
      prisma.user.findFirst.mockResolvedValue(null);
      prisma.tenant.findUnique.mockResolvedValueOnce(null);
      expect(
        (await refusal(service.signup({ ...dto, plan: 'old_plan' }))).status,
      ).toBe(400);
      expect(prisma.tenant.create).not.toHaveBeenCalled();
    });

    it('does not fail the signup when billing-service cannot be told', async () => {
      prisma.user.findFirst.mockResolvedValue(null);
      prisma.tenant.findUnique.mockResolvedValueOnce(null);
      prisma.tenant.create.mockResolvedValue({ id: 't4', name: 'Shop' });
      prisma.user.create.mockImplementation(({ data }: { data: object }) =>
        Promise.resolve({ ...user, ...data, id: 'u4' }),
      );
      billing.publish.mockRejectedValue(new Error('redis down'));
      await expect(service.signup(dto)).resolves.toEqual({
        status: 'pending',
        waitsFor: 'approval',
      });
    });

    it('starts the shop with the features of the plan asked for', async () => {
      prisma.user.findFirst.mockResolvedValue(null);
      prisma.tenant.findUnique.mockResolvedValueOnce(null);
      prisma.tenant.create.mockResolvedValue({ id: 't3', name: 'Shop' });
      prisma.user.create.mockImplementation(({ data }: { data: object }) =>
        Promise.resolve({ ...user, ...data, id: 'u3' }),
      );
      await service.signup({ ...dto, plan: 'chat' });
      expect(prisma.tenant.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          features: ['chat'],
          chatMessages: 1000,
        }) as unknown,
      });
    });

    it('creates the tenant and its admin together, storing a hashed password', async () => {
      // A test stack approving signups at once signs in
      config.get.mockReturnValue('true');
      prisma.user.findFirst.mockResolvedValue(null);
      prisma.tenant.findUnique.mockResolvedValueOnce(null);
      prisma.tenant.create.mockResolvedValue({ id: 't2' });
      prisma.user.create.mockImplementation(({ data }: { data: object }) =>
        Promise.resolve({ ...user, ...data, id: 'u2' }),
      );
      const tokens = await service.signup(dto);
      const [{ data }] = prisma.user.create.mock.calls[0] as [
        {
          data: {
            password: string;
            tenantId: string;
            role: string;
            isOwner: boolean;
          };
        },
      ];
      expect(data.tenantId).toBe('t2');
      expect(data.role).toBe('TENANT_ADMIN');
      expect(data.isOwner).toBe(true);
      expect(data.password).not.toBe(PASSWORD);
      expect(bcrypt.compareSync(PASSWORD, data.password)).toBe(true);
      if (tokens.status !== 'approved') throw new Error('expected a session');
      expect(jwt.verify<JwtPayload>(tokens.accessToken).tenantId).toBe('t2');
      expect(signupReview.alertReviewers).not.toHaveBeenCalled();
      expect(verification.sendLink).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'u2' }),
        { kind: 'email_confirm' },
      );
      // Approved at once: billing-service is told both
      expect(billing.publish).toHaveBeenCalledWith({
        kind: 'tenant_approved',
        tenantId: 't2',
      });
    });
  });
});
