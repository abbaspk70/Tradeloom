import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { MESSAGE_PATTERNS } from '@app/shared';
import type { MessagePayload } from '@app/shared';
import { TeamService } from './team.service';

// The shop's people and invitations (TeamService)
@Controller()
export class TeamController {
  constructor(private readonly team: TeamService) {}

  @MessagePattern(MESSAGE_PATTERNS.TEAM_LIST)
  list(@Payload() data: MessagePayload<typeof MESSAGE_PATTERNS.TEAM_LIST>) {
    return this.team.list(data.tenantId);
  }

  @MessagePattern(MESSAGE_PATTERNS.TEAM_INVITE)
  invite(@Payload() data: MessagePayload<typeof MESSAGE_PATTERNS.TEAM_INVITE>) {
    return this.team.invite(data.tenantId, data.actorUserId, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.TEAM_INVITE_RESEND)
  resend(
    @Payload() data: MessagePayload<typeof MESSAGE_PATTERNS.TEAM_INVITE_RESEND>,
  ) {
    return this.team.resend(data.tenantId, data.actorUserId, data.id);
  }

  @MessagePattern(MESSAGE_PATTERNS.TEAM_INVITE_CANCEL)
  cancel(
    @Payload() data: MessagePayload<typeof MESSAGE_PATTERNS.TEAM_INVITE_CANCEL>,
  ) {
    return this.team.cancel(data.tenantId, data.id);
  }

  @MessagePattern(MESSAGE_PATTERNS.TEAM_INVITE_INFO)
  info(
    @Payload() data: MessagePayload<typeof MESSAGE_PATTERNS.TEAM_INVITE_INFO>,
  ) {
    return this.team.info(data.token);
  }

  @MessagePattern(MESSAGE_PATTERNS.TEAM_INVITE_ACCEPT)
  accept(
    @Payload() data: MessagePayload<typeof MESSAGE_PATTERNS.TEAM_INVITE_ACCEPT>,
  ) {
    return this.team.accept(data);
  }

  @MessagePattern(MESSAGE_PATTERNS.TEAM_MEMBER_ROLE)
  changeRole(
    @Payload() data: MessagePayload<typeof MESSAGE_PATTERNS.TEAM_MEMBER_ROLE>,
  ) {
    return this.team.changeRole(
      data.tenantId,
      data.actorUserId,
      data.userId,
      data.dto,
    );
  }

  @MessagePattern(MESSAGE_PATTERNS.TEAM_MEMBER_REMOVE)
  remove(
    @Payload() data: MessagePayload<typeof MESSAGE_PATTERNS.TEAM_MEMBER_REMOVE>,
  ) {
    return this.team.remove(data.tenantId, data.actorUserId, data.userId);
  }
}
