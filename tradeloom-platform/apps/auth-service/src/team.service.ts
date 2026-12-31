import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { randomBytes } from 'crypto';
import { Prisma } from '@prisma/client';
import {
  BillingEvents,
  EmailOutbox,
  PrismaService,
  TEAM_INVITE_DAYS,
  getErrorMessage,
  getErrorStack,
  apiError,
} from '@app/shared';
import type {
  AcceptInviteDto,
  ChangeMemberRoleDto,
  InviteInfo,
  InviteMemberDto,
  TokenResponseDto,
} from '@app/shared';
import { AuthService } from './auth.service';
import { hashToken } from './token-hash';

const DAY_MS = 24 * 60 * 60 * 1000;

/** "Send again" queues at most one email a minute per invitation */
const RESEND_INTERVAL_MS = 60_000;

/**
 * An expired invitation stays this long, so the admin can still Send again; then it goes
 * with the name and email it holds (docs/design/personal-data.md)
 */
export const EXPIRED_INVITE_KEPT_DAYS = 7;

const memberSelect = {
  id: true,
  email: true,
  firstName: true,
  lastName: true,
  role: true,
  isOwner: true,
  lastLoginAt: true,
  createdAt: true,
} satisfies Prisma.UserSelect;

const inviteOmit = {
  tokenHash: true,
  tenantId: true,
} satisfies Prisma.TeamInviteOmit;

/** The same answer for an unknown, used or cancelled link: it tells nothing more */

/**
 * The shop's people (docs/design/team-members.md): members and invitations. The
 * owner (who signed up) is always an admin and is never removed or demoted, so a
 * shop always keeps an admin. Every lookup by id is scoped by the tenant.
 */
@Injectable()
export class TeamService {
  private readonly logger = new Logger(TeamService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly emails: EmailOutbox,
    private readonly auth: AuthService,
    private readonly billing: BillingEvents,
  ) {}

  async list(tenantId: string) {
    const [members, invites] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        where: { tenantId },
        select: memberSelect,
        orderBy: [{ isOwner: 'desc' }, { createdAt: 'asc' }, { id: 'asc' }],
      }),
      this.prisma.teamInvite.findMany({
        where: { tenantId },
        omit: inviteOmit,
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      }),
    ]);
    return { members, invites };
  }

  async invite(tenantId: string, actorUserId: string, dto: InviteMemberDto) {
    // One email, one shop: an address with an account anywhere cannot be invited.
    // The answer does not say which shop has it.
    const existing = await this.prisma.user.findUnique({
      where: { email: dto.email },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictException(apiError('hasAccount'));
    }
    const pending = await this.prisma.teamInvite.findFirst({
      where: { tenantId, email: dto.email },
      select: { id: true },
    });
    if (pending) {
      throw new ConflictException(apiError('alreadyInvited'));
    }

    const token = newInviteToken();
    const now = new Date();
    const invite = await this.prisma.teamInvite.create({
      data: {
        tenantId,
        email: dto.email,
        firstName: dto.firstName,
        lastName: dto.lastName,
        role: dto.role,
        invitedByUserId: actorUserId,
        tokenHash: hashToken(token),
        expiresAt: new Date(now.getTime() + TEAM_INVITE_DAYS * DAY_MS),
        sentAt: now,
      },
      omit: inviteOmit,
    });
    this.logger.log({
      event: 'team_member_invited',
      tenantId,
      inviteId: invite.id,
    });
    await this.queueEmail(tenantId, actorUserId, invite, token);
    return invite;
  }

  /** A new link (the old one stops working) and a new expiry, emailed again */
  async resend(tenantId: string, actorUserId: string, id: string) {
    const invite = await this.findInvite(tenantId, id);
    if (Date.now() - invite.sentAt.getTime() < RESEND_INTERVAL_MS) {
      throw new BadRequestException(apiError('inviteJustSent'));
    }
    const token = newInviteToken();
    const now = new Date();
    const updated = await this.prisma.teamInvite.update({
      where: { id: invite.id },
      data: {
        tokenHash: hashToken(token),
        expiresAt: new Date(now.getTime() + TEAM_INVITE_DAYS * DAY_MS),
        sentAt: now,
      },
      omit: inviteOmit,
    });
    this.logger.log({ event: 'team_invite_resent', tenantId, inviteId: id });
    await this.queueEmail(tenantId, actorUserId, updated, token);
    return updated;
  }

  /** Every shop's invitations expired over EXPIRED_INVITE_KEPT_DAYS ago, deleted */
  async deleteExpired(now = new Date()): Promise<number> {
    const { count } = await this.prisma.teamInvite.deleteMany({
      where: {
        expiresAt: {
          lt: new Date(now.getTime() - EXPIRED_INVITE_KEPT_DAYS * DAY_MS),
        },
      },
    });
    if (count > 0) {
      this.logger.log({ event: 'team_invites_expired_deleted', count });
    }
    return count;
  }

  async cancel(tenantId: string, id: string) {
    const { count } = await this.prisma.teamInvite.deleteMany({
      where: { id, tenantId },
    });
    if (count === 0) {
      throw new NotFoundException(apiError('inviteNotFound'));
    }
    this.logger.log({ event: 'team_invite_cancelled', tenantId, inviteId: id });
    return { success: true };
  }

  /** For the accept page: whose invitation the link is, before a password is chosen */
  async info(token: string): Promise<InviteInfo> {
    const invite = await this.validInvite(token);
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: invite.tenantId },
      select: { name: true },
    });
    return {
      shopName: tenant?.name ?? '',
      email: invite.email,
      firstName: invite.firstName,
      lastName: invite.lastName,
    };
  }

  /** Creates the account from the invitation and signs the person in */
  async accept(dto: AcceptInviteDto): Promise<TokenResponseDto> {
    const invite = await this.validInvite(dto.token);
    const password = await bcrypt.hash(dto.password, 10);

    const { created: user, handedOver } = await this.prisma.$transaction(
      async (tx) => {
        // Claim the invitation first: of two requests with the link, one creates the account
        const { count } = await tx.teamInvite.deleteMany({
          where: { id: invite.id, tokenHash: invite.tokenHash },
        });
        if (count === 0) {
          throw new BadRequestException(apiError('inviteInvalid'));
        }
        // A demo's hand-over (go-to-market.md M3): the person becomes its owner and the
        // shop stops being a demo
        const handedOver = await tx.tenant.updateMany({
          where: {
            id: invite.tenantId,
            demoUntil: { not: null },
            // A demo has nobody yet: its first person becomes the owner
            users: { none: {} },
          },
          data: { demoUntil: null },
        });
        try {
          const created = await tx.user.create({
            data: {
              tenantId: invite.tenantId,
              email: invite.email,
              password,
              firstName: invite.firstName,
              lastName: invite.lastName,
              role: invite.role,
              // Accepting signs the person in
              lastLoginAt: new Date(),
              // The invitation came by email (docs/design/onboarding.md OB1)
              emailVerifiedAt: new Date(),
              // A demo's first person is its owner
              ...(handedOver.count > 0 && { isOwner: true }),
            },
          });
          return { created, handedOver: handedOver.count > 0 };
        } catch (error) {
          // The address got an account meanwhile (another shop's invitation, a signup)
          if (
            error instanceof Prisma.PrismaClientKnownRequestError &&
            error.code === 'P2002'
          ) {
            throw new ConflictException(apiError('hasAccount'));
          }
          throw error;
        }
      },
    );
    this.logger.log({
      event: handedOver ? 'demo_accepted' : 'team_invite_accepted',
      tenantId: user.tenantId,
      userId: user.id,
    });
    if (handedOver) await this.startPlan(user.tenantId);
    return this.auth.signIn(user);
  }

  async changeRole(
    tenantId: string,
    actorUserId: string,
    userId: string,
    dto: ChangeMemberRoleDto,
  ) {
    const member = await this.findMember(tenantId, userId);
    if (member.isOwner) {
      throw new BadRequestException(apiError('ownerAlwaysAdmin'));
    }
    const updated = await this.prisma.user.update({
      where: { id: member.id },
      data: { role: dto.role },
      select: memberSelect,
    });
    this.logger.log({
      event: 'team_member_role_changed',
      tenantId,
      userId,
      role: dto.role,
      byUserId: actorUserId,
    });
    return updated;
  }

  /**
   * Deletes the account: its sessions, API tokens and reset links go with it
   * (Cascade). Change sets keep the id. Takes effect at once: every request reads
   * the user (AuthService.validateToken).
   */
  async remove(tenantId: string, actorUserId: string, userId: string) {
    const member = await this.findMember(tenantId, userId);
    if (member.isOwner) {
      throw new BadRequestException(apiError('ownerNotRemovable'));
    }
    if (member.id === actorUserId) {
      throw new BadRequestException(apiError('cannotRemoveYourself'));
    }
    await this.prisma.user.deleteMany({ where: { id: member.id, tenantId } });
    this.logger.log({
      event: 'team_member_removed',
      tenantId,
      userId,
      byUserId: actorUserId,
    });
    return { success: true };
  }

  private async findMember(tenantId: string, userId: string) {
    const member = await this.prisma.user.findFirst({
      where: { id: userId, tenantId },
      select: { id: true, isOwner: true },
    });
    if (!member) {
      throw new NotFoundException(apiError('memberNotFound'));
    }
    return member;
  }

  private async findInvite(tenantId: string, id: string) {
    const invite = await this.prisma.teamInvite.findFirst({
      where: { id, tenantId },
    });
    if (!invite) {
      throw new NotFoundException(apiError('inviteNotFound'));
    }
    return invite;
  }

  private async validInvite(token: string) {
    const invite = await this.prisma.teamInvite.findUnique({
      where: { tokenHash: hashToken(token) },
    });
    if (!invite) {
      throw new BadRequestException(apiError('inviteInvalid'));
    }
    if (invite.expiresAt <= new Date()) {
      throw new BadRequestException(apiError('inviteExpired'));
    }
    return invite;
  }

  /**
   * After the invitation is saved. A queue that cannot be reached is logged and the
   * invitation kept: the admin sees it listed and can send it again.
   */
  /**
   * billing-service starts the plan the hand-over chose, like an approved signup's. After
   * the commit; a lost event leaves the shop on the Demo plan until the operator changes it
   * on the Shops screen.
   */
  private async startPlan(tenantId: string): Promise<void> {
    try {
      await this.billing.publish({ kind: 'tenant_approved', tenantId });
    } catch (error) {
      this.logger.error(
        {
          event: 'billing_demo_accept_event_failed',
          tenantId,
          error: getErrorMessage(error),
        },
        getErrorStack(error),
      );
    }
  }

  private async queueEmail(
    tenantId: string,
    actorUserId: string,
    invite: { id: string; email: string; firstName: string },
    token: string,
  ) {
    try {
      const [tenant, actor] = await Promise.all([
        this.prisma.tenant.findUnique({
          where: { id: tenantId },
          select: { name: true },
        }),
        this.prisma.user.findFirst({
          where: { id: actorUserId, tenantId },
          select: { firstName: true, lastName: true },
        }),
      ]);
      await this.emails.queue({
        tenantId,
        kind: 'team_invite',
        to: invite.email,
        data: {
          shopName: tenant?.name ?? '',
          // Empty: the email says "an admin" in its language
          inviterName: actor
            ? `${actor.firstName} ${actor.lastName}`.trim()
            : '',
          firstName: invite.firstName,
          token,
        },
        ref: { resourceType: 'team_invite', resourceId: invite.id },
      });
    } catch (error) {
      this.logger.error({
        event: 'team_invite_email_not_queued',
        tenantId,
        inviteId: invite.id,
        error: getErrorMessage(error),
      });
    }
  }
}

/** 32 random bytes: hashed without salt, as refresh and API tokens */
const newInviteToken = () => randomBytes(32).toString('base64url');
