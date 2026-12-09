import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { MESSAGE_PATTERNS } from '@app/shared';
import type { MessagePayload } from '@app/shared';
import { EntityDraftService } from './entity-draft.service';

@Controller()
export class EntityDraftController {
  constructor(private readonly entityDrafts: EntityDraftService) {}

  @MessagePattern(MESSAGE_PATTERNS.ENTITY_DRAFTS_CREATE)
  create(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.ENTITY_DRAFTS_CREATE>,
  ) {
    return this.entityDrafts.create(
      data.tenantId,
      { userId: data.userId, apiTokenId: data.apiTokenId },
      data.dto,
    );
  }

  @MessagePattern(MESSAGE_PATTERNS.ENTITY_CHANGE_SET_FIND_ALL)
  findAll(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.ENTITY_CHANGE_SET_FIND_ALL>,
  ) {
    const { tenantId, ...query } = data;
    return this.entityDrafts.findPage(tenantId, query);
  }

  @MessagePattern(MESSAGE_PATTERNS.ENTITY_CHANGE_SET_FIND_ONE)
  findOne(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.ENTITY_CHANGE_SET_FIND_ONE>,
  ) {
    return this.entityDrafts.findOne(data.tenantId, data.id);
  }

  @MessagePattern(MESSAGE_PATTERNS.ENTITY_CHANGE_SET_APPROVE)
  approve(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.ENTITY_CHANGE_SET_APPROVE>,
  ) {
    return this.entityDrafts.approve(
      data.tenantId,
      data.id,
      data.userId,
      data.dto,
    );
  }

  @MessagePattern(MESSAGE_PATTERNS.ENTITY_CHANGE_SET_REJECT)
  reject(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.ENTITY_CHANGE_SET_REJECT>,
  ) {
    return this.entityDrafts.reject(data.tenantId, data.id, data.userId);
  }
}
