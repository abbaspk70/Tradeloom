import { Injectable, Logger } from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcryptjs';
import { randomUUID } from 'crypto';
import { hashToken } from './token-hash';
import { SignupReviewService } from './signup-review.service';
import { EmailVerificationService } from './email-verification.service';
import { tenantAccessRefusal, tenantAccessSelect } from './tenant-access';
import {
  BillingEvents,
  DEFAULT_PLAN_KEY,
  EmailOutbox,
  PrismaService,
  firstFreeSlug,
  toSlug,
  UserRole as SharedUserRole,
  getErrorMessage,
  getErrorStack,
  uiLanguageOf,
  apiError,
  type ApiErrorCode,
  type ApiErrorBody,
} from '@app/shared';
import type {
  ChangePasswordDto,
  ForgotPasswordDto,
  JwtPayload,
  LoginDto,
  ResetPasswordDto,
  SignupDto,
  SignupResult,
  TenantFeature,
  TokenResponseDto,
  UpdateProfileDto,
  ValidatedToken,
} from '@app/shared';
import { User, UserRole, Prisma } from '@prisma/client';

// Helper functions to throw RPC exceptions with status codes
// One reset email a minute per account (forgotPassword)
const RESET_EMAIL_INTERVAL_MS = 60_000;

const throwUnauthorized = (error: ApiErrorBody): never => {
  throw new RpcException({ status: 401, ...error });
};

const throwConflict = (error: ApiErrorBody): never => {
  throw new RpcException({ status: 409, ...error });
};

const throwNotFound = (error: ApiErrorBody): never => {
  throw new RpcException({ status: 404, ...error });
};

const throwForbidden = (error: ApiErrorBody): never => {
  throw new RpcException({ status: 403, ...error });
};

const throwBadRequest = (error: ApiErrorBody): never => {
  throw new RpcException({ status: 400, ...error });
};

// Compared against when the e-mail is unknown, so a login takes as long whether or
// not the account exists (the time would otherwise tell which e-mails have one)
const NO_USER_PASSWORD_HASH =
  '$2b$10$6JmjAhteZ.gWDjbqf/jb6OYm5tUE56zhpbqTZwF8z81efJQP32zhG';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly emails: EmailOutbox,
    private readonly signupReview: SignupReviewService,
    private readonly billing: BillingEvents,
    private readonly verification: EmailVerificationService,
  ) {}

  /**
   * The shop's address: the one asked for (older signup pages; 409 when taken), else made
   * from its name, with a number when another shop has it (dashboard-redesign.md → Signup
   * changes). Two signups of one name at the same moment: the second gets a 409 from the
   * unique index and can send again.
   */
  private async shopSlug(signupDto: SignupDto): Promise<string> {
    if (signupDto.companySlug) {
      const existingTenant = await this.prisma.tenant.findUnique({
        where: { slug: signupDto.companySlug },
      });
      if (existingTenant) {
        throwConflict(apiError('slugTaken', { slug: signupDto.companySlug }));
      }
      return signupDto.companySlug;
    }
    const base = toSlug(signupDto.companyName) || 'shop';
    const taken = await this.prisma.tenant.findMany({
      where: { slug: { startsWith: base } },
      select: { slug: true },
    });
    return firstFreeSlug(
      base,
      taken.map((tenant) => tenant.slug),
    );
  }

  /**
   * Combined signup: creates tenant + owner user in one transaction. The shop waits
   * (docs/design/signup-approval.md), so no session is returned: for a super admin's
   * approval, or, when signups are not approved by hand, for the owner to confirm the
   * email. SIGNUP_AUTO_APPROVE=true (test stacks only, never on the server) approves it
   * at once and signs in.
   */
  async signup(signupDto: SignupDto): Promise<SignupResult> {
    const autoApprove =
      this.configService.get<string>('SIGNUP_AUTO_APPROVE') === 'true';
    // Emails are globally unique: one email, one shop
    const existingUser = await this.prisma.user.findFirst({
      where: { email: signupDto.email },
    });

    if (existingUser) {
      throwConflict(apiError('emailTaken'));
    }

    const slug = await this.shopSlug(signupDto);

    // A plan the Plans screen offers (billing.md § 2): its features are the shop's first;
    // billing-service owns them from here
    const planKey = signupDto.plan ?? DEFAULT_PLAN_KEY;
    const plan = await this.prisma.plan.findFirst({
      where: { key: planKey, offered: true },
      select: {
        key: true,
        name: true,
        features: true,
        monthlyMessages: true,
        chatServices: true,
      },
    });
    if (!plan) {
      return throwBadRequest(apiError('planNotOffered', { plan: planKey }));
    }

    const hashedPassword = await bcrypt.hash(signupDto.password, 10);

    // Create tenant and user in a transaction
    const result = await this.prisma.$transaction(async (tx) => {
      const tenant = await tx.tenant.create({
        data: {
          name: signupDto.companyName,
          slug,
          domain: signupDto.domain,
          settings: (signupDto.settings as Prisma.InputJsonValue) || {},
          approval: autoApprove ? 'approved' : 'pending',
          reviewedAt: autoApprove ? new Date() : null,
          features: plan.features,
          chatMessages: plan.monthlyMessages,
          chatServices: plan.chatServices,
        },
      });

      const user = await tx.user.create({
        data: {
          email: signupDto.email,
          password: hashedPassword,
          firstName: signupDto.firstName,
          lastName: signupDto.lastName,
          tenantId: tenant.id,
          role: UserRole.TENANT_ADMIN, // The owner is always an admin
          // The signup page's language, so the signup emails and screens follow it
          language: signupDto.language ?? null,
          isOwner: true,
          // Approved at once (test stacks), the signup is the first sign-in
          lastLoginAt: autoApprove ? new Date() : null,
        },
      });

      return { tenant, user };
    });

    await this.tellBilling(result.tenant.id, plan.key, autoApprove);
    if (autoApprove) {
      await this.verification.sendLink(result.user, { kind: 'email_confirm' });
      return { status: 'approved', ...(await this.signIn(result.user)) };
    }
    const opensOnConfirm = !(await this.signupReview.approvesByHand());
    // The confirm link (docs/design/onboarding.md OB1), with the news that the signup arrived
    await this.verification.sendLink(result.user, {
      kind: 'signup_received',
      shopName: result.tenant.name,
      opensOnConfirm,
    });
    this.logger.log({
      event: 'signup_pending',
      tenantId: result.tenant.id,
      plan: plan.key,
      waitsFor: opensOnConfirm ? 'email' : 'approval',
    });
    await this.signupReview.alertReviewers(
      result.tenant,
      plan.name,
      result.user,
      opensOnConfirm,
    );
    return {
      status: 'pending',
      waitsFor: opensOnConfirm ? 'email' : 'approval',
    };
  }

  /**
   * billing-service makes the shop's subscription (and starts it when approved at once).
   * After the signup committed: a lost event must not fail the signup (the person could
   * not sign up again with the same email); billing-service makes a missing subscription
   * from the shop's features when the shop is approved or its plan is changed.
   */
  private async tellBilling(
    tenantId: string,
    plan: string,
    approved: boolean,
  ): Promise<void> {
    try {
      await this.billing.publish({ kind: 'tenant_signed_up', tenantId, plan });
      if (approved) {
        await this.billing.publish({ kind: 'tenant_approved', tenantId });
      }
    } catch (error) {
      this.logger.error(
        {
          event: 'billing_signup_event_failed',
          tenantId,
          error: getErrorMessage(error),
        },
        getErrorStack(error),
      );
    }
  }

  async login(loginDto: LoginDto): Promise<TokenResponseDto> {
    // Emails are globally unique, so the email alone finds the shop
    const user = await this.prisma.user.findFirst({
      where: { email: loginDto.email },
    });

    const isPasswordValid = await bcrypt.compare(
      loginDto.password,
      user?.password ?? NO_USER_PASSWORD_HASH,
    );
    if (!user || !isPasswordValid) {
      return throwUnauthorized(apiError('invalidCredentials'));
    }

    if (!user.isActive) {
      return throwUnauthorized(apiError('accountDeactivated'));
    }

    await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });
    return this.signIn(user);
  }

  /**
   * Every request's check (the gateway's JwtAuthGuard). The token's signature is not
   * enough: the user and the shop's access are read, so a removed member, a changed
   * role or a deactivated shop takes effect at once instead of when the 15-minute
   * token runs out.
   */
  async validateToken(token: string): Promise<ValidatedToken | null> {
    let payload: JwtPayload;
    try {
      payload = this.jwtService.verify<JwtPayload>(token);
    } catch {
      return null;
    }
    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: {
        email: true,
        role: true,
        isActive: true,
        tenantId: true,
        tenant: { select: tenantAccessSelect },
      },
    });
    if (
      !user ||
      !user.isActive ||
      user.tenantId !== payload.tenantId ||
      tenantAccessRefusal(user.tenant)
    ) {
      return null;
    }
    return {
      ...payload,
      email: user.email,
      role: SharedUserRole[user.role],
      features: user.tenant.features,
    };
  }

  async refreshToken(refreshTokenValue: string): Promise<TokenResponseDto> {
    const refreshToken = await this.prisma.refreshToken.findUnique({
      where: { token: hashToken(refreshTokenValue) },
      include: { user: true },
    });

    if (!refreshToken) {
      return throwUnauthorized(apiError('invalidRefreshToken'));
    }

    if (refreshToken.expiresAt < new Date()) {
      await this.prisma.refreshToken.deleteMany({
        where: { id: refreshToken.id },
      });
      return throwUnauthorized(apiError('refreshTokenExpired'));
    }

    if (!refreshToken.user.isActive) {
      return throwUnauthorized(apiError('accountDeactivated'));
    }

    // Rotation: the request that deletes the token gets new ones. Two requests
    // with the same token (a retry, a replayed copy) cannot both succeed.
    const { count } = await this.prisma.refreshToken.deleteMany({
      where: { id: refreshToken.id },
    });
    if (count === 0) {
      return throwUnauthorized(apiError('invalidRefreshToken'));
    }

    return this.signIn(refreshToken.user);
  }

  /** /auth/me: the user, their shop's name (the dashboard's frame) and what its plan gives */
  async getUser(
    userId: string,
    tenantId: string,
  ): Promise<
    Omit<User, 'password'> & { features: TenantFeature[]; tenantName: string }
  > {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, tenantId },
      omit: { password: true },
      include: { tenant: { select: { features: true, name: true } } },
    });

    if (!user) {
      return throwNotFound(apiError('userNotFound'));
    }

    const { tenant, ...rest } = user;
    return { ...rest, features: tenant.features, tenantName: tenant.name };
  }

  // Password Reset: Generate reset token
  async forgotPassword(dto: ForgotPasswordDto): Promise<{ message: string }> {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email },
    });

    // Always return success message to prevent email enumeration
    if (!user) {
      return {
        message:
          'If an account exists with this email, a reset link will be sent',
      };
    }

    // One email a minute per account: the route is public, so a stranger knowing the
    // address could otherwise fill its inbox. The answer stays the same either way.
    const recent = await this.prisma.passwordResetToken.findFirst({
      where: {
        userId: user.id,
        used: false,
        createdAt: { gt: new Date(Date.now() - RESET_EMAIL_INTERVAL_MS) },
      },
      select: { id: true },
    });
    if (recent) {
      this.logger.log({ event: 'password_reset_throttled', userId: user.id });
      return {
        message:
          'If an account exists with this email, a reset link will be sent',
      };
    }

    // Invalidate any existing reset tokens
    await this.prisma.passwordResetToken.updateMany({
      where: { userId: user.id, used: false },
      data: { used: true },
    });

    // Create new reset token (expires in 1 hour)
    const resetToken = randomUUID();
    await this.prisma.passwordResetToken.create({
      data: {
        token: hashToken(resetToken),
        userId: user.id,
        expiresAt: new Date(Date.now() + 60 * 60 * 1000), // 1 hour
      },
    });

    // The token reaches only the account owner, by email (docs/design/emails.md,
    // email 7); never in the response. A queue that cannot be reached is logged: the
    // answer must not tell whether the account exists.
    try {
      await this.emails.queue({
        tenantId: user.tenantId,
        kind: 'password_reset',
        to: user.email,
        language: uiLanguageOf(user.language),
        data: { email: user.email, token: resetToken },
        ref: { resourceType: 'user', resourceId: user.id },
      });
    } catch (error) {
      this.logger.error({
        event: 'password_reset_email_not_queued',
        userId: user.id,
        error: getErrorMessage(error),
      });
    }
    return {
      message:
        'If an account exists with this email, a reset link will be sent',
    };
  }

  // Password Reset: Verify token and set new password
  async resetPassword(dto: ResetPasswordDto): Promise<{ message: string }> {
    const resetToken = await this.prisma.passwordResetToken.findUnique({
      where: { token: hashToken(dto.token) },
      include: { user: true },
    });

    if (!resetToken) {
      return throwBadRequest(apiError('resetTokenInvalid'));
    }

    if (resetToken.used) {
      return throwBadRequest(apiError('resetTokenUsed'));
    }

    if (resetToken.expiresAt < new Date()) {
      return throwBadRequest(apiError('resetTokenExpired'));
    }

    const hashedPassword = await bcrypt.hash(dto.newPassword, 10);

    await this.prisma.$transaction(async (tx) => {
      // Claim the token first: of two requests with it, only one sets a password
      const claimed = await tx.passwordResetToken.updateMany({
        where: { id: resetToken.id, used: false },
        data: { used: true },
      });
      if (claimed.count === 0) {
        throwBadRequest(apiError('resetTokenUsed'));
      }
      await tx.user.update({
        where: { id: resetToken.userId },
        // The link came by email, so the address is the person's
        data: {
          password: hashedPassword,
          emailVerifiedAt: resetToken.user.emailVerifiedAt ?? new Date(),
        },
      });
      // Sessions opened with the old password end
      await tx.refreshToken.deleteMany({
        where: { userId: resetToken.userId },
      });
    });

    return { message: 'Password has been reset successfully' };
  }

  // Profile Update
  async updateProfile(
    userId: string,
    dto: UpdateProfileDto,
  ): Promise<Omit<User, 'password'>> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user) {
      return throwNotFound(apiError('userNotFound'));
    }

    // If email is being changed, check for conflicts
    const emailChanged = !!dto.email && dto.email !== user.email;
    if (emailChanged) {
      const existingUser = await this.prisma.user.findUnique({
        where: { email: dto.email },
      });

      if (existingUser) {
        throwConflict(apiError('emailInUse'));
      }
    }

    const updatedUser = await this.prisma.user.update({
      where: { id: userId },
      data: {
        ...(dto.firstName && { firstName: dto.firstName }),
        ...(dto.lastName && { lastName: dto.lastName }),
        ...(dto.email && { email: dto.email }),
        ...(dto.language !== undefined && { language: dto.language }),
        // A new address is unconfirmed until its link is opened
        ...(emailChanged && { emailVerifiedAt: null }),
      },
      omit: { password: true },
    });
    if (emailChanged) {
      await this.verification.sendLink(updatedUser, { kind: 'email_confirm' });
    }

    return updatedUser;
  }

  // Change Password (requires current password)
  async changePassword(
    userId: string,
    dto: ChangePasswordDto,
  ): Promise<{ message: string }> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user) {
      return throwNotFound(apiError('userNotFound'));
    }

    const isCurrentPasswordValid = await bcrypt.compare(
      dto.currentPassword,
      user.password,
    );
    if (!isCurrentPasswordValid) {
      throwUnauthorized(apiError('wrongCurrentPassword'));
    }

    const hashedPassword = await bcrypt.hash(dto.newPassword, 10);

    // One transaction: a new password with the old sessions still valid would
    // defeat changing it after a leak
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: userId },
        data: { password: hashedPassword },
      }),
      this.prisma.refreshToken.deleteMany({ where: { userId: user.id } }),
    ]);

    return { message: 'Password changed successfully' };
  }

  /**
   * A new session: an access token and a stored refresh token. Every way in (login,
   * refresh, accepting an invitation) comes here, so a shop waiting for approval,
   * rejected or deactivated gets none (403: signed in, not allowed).
   */
  /** A waiting shop that opens with its owner's confirmed email says so instead */
  private async waitingRefusal(
    user: User,
    refusal: ApiErrorCode,
  ): Promise<ApiErrorCode> {
    if (
      refusal === 'signupPending' &&
      user.isOwner &&
      !user.emailVerifiedAt &&
      !(await this.signupReview.approvesByHand())
    ) {
      return 'confirmEmailFirst';
    }
    return refusal;
  }

  async signIn(user: User): Promise<TokenResponseDto> {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: user.tenantId },
      select: tenantAccessSelect,
    });
    const refusal = tenant ? tenantAccessRefusal(tenant) : 'shopGone';
    if (refusal) {
      return throwForbidden(apiError(await this.waitingRefusal(user, refusal)));
    }
    const payload: JwtPayload = {
      sub: user.id,
      email: user.email,
      tenantId: user.tenantId,
      // Prisma enum values (TENANT_ADMIN) are the shared enum's keys; its values (tenant_admin) are what @Roles checks
      role: SharedUserRole[user.role],
    };

    const accessToken = this.jwtService.sign(payload);
    const refreshTokenValue = randomUUID();

    // Store refresh token in database (expires in 7 days)
    await this.prisma.refreshToken.create({
      data: {
        token: hashToken(refreshTokenValue),
        userId: user.id,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      },
    });

    return {
      accessToken,
      refreshToken: refreshTokenValue,
      expiresIn: 900, // 15 minutes in seconds
    };
  }
}
