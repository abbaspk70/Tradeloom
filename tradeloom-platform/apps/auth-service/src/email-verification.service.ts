import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { randomBytes } from 'crypto';
import {
  EmailOutbox,
  PrismaService,
  getErrorMessage,
  uiLanguageOf,
  apiError,
} from '@app/shared';
import type {
  ResendVerificationDto,
  VerifyEmailDto,
  VerifyEmailResult,
} from '@app/shared';
import { SignupReviewService } from './signup-review.service';
import { hashToken } from './token-hash';

/** A signup may wait this long for approval, so the link lasts as long */
export const EMAIL_CONFIRM_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;
// One email a minute per account: Send again is public
const RESEND_INTERVAL_MS = 60_000;

const RESEND_ANSWER = {
  message: 'If this email has an account to confirm, a new link is on its way',
};

/** Which confirm email to send: while the shop waits, or the link alone */
export type ConfirmEmail =
  | { kind: 'signup_received'; shopName: string; opensOnConfirm: boolean }
  | { kind: 'email_confirm' };

interface ConfirmUser {
  id: string;
  tenantId: string;
  email: string;
  firstName: string;
  /** The person's language (User.language): the email's */
  language: string | null;
}

/**
 * Whether a person's email is theirs (docs/design/onboarding.md OB1): a single-use link,
 * only its hash stored, one per user. While signups are not approved by hand, the owner's
 * confirmation opens the waiting shop (docs/design/signup-approval.md).
 */
@Injectable()
export class EmailVerificationService {
  private readonly logger = new Logger(EmailVerificationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly emails: EmailOutbox,
    private readonly signupReview: SignupReviewService,
  ) {}

  /**
   * A new link (replacing the user's earlier one) and its email. After the caller's
   * write committed: a failed queue is logged and never fails the signup or the profile
   * change; Send again makes a new one.
   */
  async sendLink(user: ConfirmUser, email: ConfirmEmail): Promise<void> {
    const token = randomBytes(32).toString('base64url');
    const data = {
      token: hashToken(token),
      expiresAt: new Date(Date.now() + EMAIL_CONFIRM_DAYS * DAY_MS),
      createdAt: new Date(),
    };
    try {
      await this.prisma.emailVerificationToken.upsert({
        where: { userId: user.id },
        create: { ...data, userId: user.id },
        update: data,
      });
      await this.emails.queue({
        tenantId: user.tenantId,
        to: user.email,
        language: uiLanguageOf(user.language),
        ref: { resourceType: 'user', resourceId: user.id },
        ...(email.kind === 'signup_received'
          ? {
              kind: 'signup_received',
              data: {
                shopName: email.shopName,
                firstName: user.firstName,
                token,
                ...(email.opensOnConfirm && { opensOnConfirm: true }),
              },
            }
          : {
              kind: 'email_confirm',
              data: { firstName: user.firstName, token },
            }),
      });
    } catch (error) {
      // Never the address or the token in the log
      this.logger.error({
        event: 'email_confirm_not_queued',
        userId: user.id,
        error: getErrorMessage(error),
      });
    }
  }

  /** The confirm link: works once, while it lasts; an owner's may open the waiting shop */
  async verify(dto: VerifyEmailDto): Promise<VerifyEmailResult> {
    const link = await this.prisma.emailVerificationToken.findUnique({
      where: { token: hashToken(dto.token) },
      select: {
        id: true,
        userId: true,
        expiresAt: true,
        user: { select: { tenantId: true, isOwner: true } },
      },
    });
    if (!link || link.expiresAt < new Date()) {
      throw new BadRequestException(apiError('linkUsedOrExpired'));
    }
    await this.prisma.$transaction(async (tx) => {
      // Claim the link first: of two requests with it, one confirms
      const claimed = await tx.emailVerificationToken.deleteMany({
        where: { id: link.id },
      });
      if (claimed.count === 0) {
        throw new BadRequestException(apiError('linkUsedOrExpired'));
      }
      await tx.user.update({
        where: { id: link.userId },
        data: { emailVerifiedAt: new Date() },
      });
    });
    this.logger.log({ event: 'email_confirmed', userId: link.userId });
    if (
      link.user.isOwner &&
      (await this.signupReview.approveOnConfirmedEmail(link.user.tenantId))
    ) {
      return {
        message: 'Your email is confirmed and your shop is open',
        shopOpened: true,
      };
    }
    return { message: 'Your email is confirmed' };
  }

  /** Send again: the same answer whether or not the address has an account to confirm */
  async resend(dto: ResendVerificationDto): Promise<{ message: string }> {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email },
      select: {
        id: true,
        tenantId: true,
        email: true,
        firstName: true,
        language: true,
        emailVerifiedAt: true,
        emailVerificationToken: { select: { createdAt: true } },
      },
    });
    if (!user || user.emailVerifiedAt) return RESEND_ANSWER;
    const sentAt = user.emailVerificationToken?.createdAt;
    if (sentAt && sentAt.getTime() > Date.now() - RESEND_INTERVAL_MS) {
      this.logger.log({ event: 'email_confirm_throttled', userId: user.id });
      return RESEND_ANSWER;
    }
    await this.sendLink(user, { kind: 'email_confirm' });
    return RESEND_ANSWER;
  }
}
