import {
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Post,
  Put,
} from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import { Throttle } from '@nestjs/throttler';
import {
  AcceptInviteSchema,
  ChangeMemberRoleSchema,
  InviteMemberSchema,
  InviteTokenSchema,
  MESSAGE_PATTERNS,
  SERVICES,
  UserRole,
  sendMessage,
} from '@app/shared';
import type {
  AcceptInviteDto,
  AuthenticatedUser,
  ChangeMemberRoleDto,
  InviteMemberDto,
  InviteTokenDto,
} from '@app/shared';
import { CurrentUser } from '../decorators/current-user.decorator';
import { Public } from '../decorators/public.decorator';
import { Roles } from '../decorators/roles.decorator';
import { ZodBody } from '../decorators/zod.decorator';
import { PASSWORD_THROTTLE } from '../throttle';

const ADMINS = [UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN] as const;

/**
 * The shop's people (docs/design/team-members.md). Managing them is for admins; the
 * two invitation routes are public (the invited person has no account yet) and
 * rate-limited like the password routes. No route accepts API tokens.
 */
@Controller('team')
export class TeamController {
  constructor(
    @Inject(SERVICES.AUTH) private readonly authClient: ClientProxy,
  ) {}

  @Get()
  @Roles(...ADMINS)
  async list(@CurrentUser() user: AuthenticatedUser) {
    return sendMessage(this.authClient, MESSAGE_PATTERNS.TEAM_LIST, {
      tenantId: user.tenantId,
    });
  }

  @Post('invites')
  @Roles(...ADMINS)
  async invite(
    @CurrentUser() user: AuthenticatedUser,
    @ZodBody(InviteMemberSchema) dto: InviteMemberDto,
  ) {
    return sendMessage(this.authClient, MESSAGE_PATTERNS.TEAM_INVITE, {
      tenantId: user.tenantId,
      actorUserId: user.userId,
      dto,
    });
  }

  @Post('invites/:id/resend')
  @Roles(...ADMINS)
  @HttpCode(HttpStatus.OK)
  async resend(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return sendMessage(this.authClient, MESSAGE_PATTERNS.TEAM_INVITE_RESEND, {
      tenantId: user.tenantId,
      actorUserId: user.userId,
      id,
    });
  }

  @Delete('invites/:id')
  @Roles(...ADMINS)
  async cancel(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return sendMessage(this.authClient, MESSAGE_PATTERNS.TEAM_INVITE_CANCEL, {
      tenantId: user.tenantId,
      id,
    });
  }

  /** The accept page: whose invitation a link is (the token in the body, not the URL) */
  @Public()
  @Throttle(PASSWORD_THROTTLE)
  @Post('invites/lookup')
  @HttpCode(HttpStatus.OK)
  async info(@ZodBody(InviteTokenSchema) dto: InviteTokenDto) {
    return sendMessage(this.authClient, MESSAGE_PATTERNS.TEAM_INVITE_INFO, dto);
  }

  /** Creates the account and signs the person in (the same answer as a login) */
  @Public()
  @Throttle(PASSWORD_THROTTLE)
  @Post('invites/accept')
  @HttpCode(HttpStatus.OK)
  async accept(@ZodBody(AcceptInviteSchema) dto: AcceptInviteDto) {
    return sendMessage(
      this.authClient,
      MESSAGE_PATTERNS.TEAM_INVITE_ACCEPT,
      dto,
    );
  }

  @Put('members/:id/role')
  @Roles(...ADMINS)
  async changeRole(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') userId: string,
    @ZodBody(ChangeMemberRoleSchema) dto: ChangeMemberRoleDto,
  ) {
    return sendMessage(this.authClient, MESSAGE_PATTERNS.TEAM_MEMBER_ROLE, {
      tenantId: user.tenantId,
      actorUserId: user.userId,
      userId,
      dto,
    });
  }

  @Delete('members/:id')
  @Roles(...ADMINS)
  async remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') userId: string,
  ) {
    return sendMessage(this.authClient, MESSAGE_PATTERNS.TEAM_MEMBER_REMOVE, {
      tenantId: user.tenantId,
      actorUserId: user.userId,
      userId,
    });
  }
}
