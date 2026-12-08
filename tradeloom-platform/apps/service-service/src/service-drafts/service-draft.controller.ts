import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { MESSAGE_PATTERNS } from '@app/shared';
import type { MessagePayload } from '@app/shared';
import { ServiceDraftService } from './service-draft.service';

@Controller()
export class ServiceDraftController {
  constructor(private readonly serviceDrafts: ServiceDraftService) {}

  @MessagePattern(MESSAGE_PATTERNS.SERVICE_DRAFTS_CREATE)
  create(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.SERVICE_DRAFTS_CREATE>,
  ) {
    return this.serviceDrafts.create(
      data.tenantId,
      {
        userId: data.userId,
        apiTokenId: data.apiTokenId,
        apiTokenScopes: data.apiTokenScopes,
      },
      data.dto,
    );
  }

  @MessagePattern(MESSAGE_PATTERNS.SERVICE_CHANGE_SET_FIND_ALL)
  findAll(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.SERVICE_CHANGE_SET_FIND_ALL>,
  ) {
    const { tenantId, ...query } = data;
    return this.serviceDrafts.findPage(tenantId, query);
  }

  @MessagePattern(MESSAGE_PATTERNS.SERVICE_CHANGE_SET_FIND_ONE)
  findOne(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.SERVICE_CHANGE_SET_FIND_ONE>,
  ) {
    return this.serviceDrafts.findOne(data.tenantId, data.id);
  }

  @MessagePattern(MESSAGE_PATTERNS.SERVICE_CHANGE_SET_APPROVE)
  approve(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.SERVICE_CHANGE_SET_APPROVE>,
  ) {
    return this.serviceDrafts.approve(
      data.tenantId,
      data.id,
      data.userId,
      data.dto,
    );
  }

  @MessagePattern(MESSAGE_PATTERNS.SERVICE_CHANGE_SET_REJECT)
  reject(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.SERVICE_CHANGE_SET_REJECT>,
  ) {
    return this.serviceDrafts.reject(data.tenantId, data.id, data.userId);
  }

  @MessagePattern(MESSAGE_PATTERNS.SERVICE_DRAFT_EDIT)
  editDraft(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.SERVICE_DRAFT_EDIT>,
  ) {
    return this.serviceDrafts.editDraft(
      data.tenantId,
      data.id,
      data.draftId,
      data.userId,
      data.dto,
    );
  }
}
