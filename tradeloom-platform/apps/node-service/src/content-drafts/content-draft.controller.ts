import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { MESSAGE_PATTERNS } from '@app/shared';
import type { MessagePayload } from '@app/shared';
import { ContentDraftService } from './content-draft.service';

@Controller()
export class ContentDraftController {
  constructor(private readonly contentDrafts: ContentDraftService) {}

  @MessagePattern(MESSAGE_PATTERNS.CONTENT_DRAFTS_CREATE)
  create(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.CONTENT_DRAFTS_CREATE>,
  ) {
    return this.contentDrafts.create(
      data.tenantId,
      { userId: data.userId, apiTokenId: data.apiTokenId },
      data.dto,
    );
  }

  @MessagePattern(MESSAGE_PATTERNS.CONTENT_CHANGE_SET_FIND_ALL)
  findAll(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.CONTENT_CHANGE_SET_FIND_ALL>,
  ) {
    const { tenantId, ...query } = data;
    return this.contentDrafts.findPage(tenantId, query);
  }

  @MessagePattern(MESSAGE_PATTERNS.CONTENT_CHANGE_SET_FIND_ONE)
  findOne(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.CONTENT_CHANGE_SET_FIND_ONE>,
  ) {
    return this.contentDrafts.findOne(data.tenantId, data.id);
  }

  @MessagePattern(MESSAGE_PATTERNS.CONTENT_CHANGE_SET_APPROVE)
  approve(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.CONTENT_CHANGE_SET_APPROVE>,
  ) {
    return this.contentDrafts.approve(
      data.tenantId,
      data.id,
      data.userId,
      data.dto,
    );
  }

  @MessagePattern(MESSAGE_PATTERNS.CONTENT_CHANGE_SET_REJECT)
  reject(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.CONTENT_CHANGE_SET_REJECT>,
  ) {
    return this.contentDrafts.reject(data.tenantId, data.id, data.userId);
  }

  @MessagePattern(MESSAGE_PATTERNS.CONTENT_DRAFT_EDIT)
  editDraft(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.CONTENT_DRAFT_EDIT>,
  ) {
    return this.contentDrafts.editDraft(
      data.tenantId,
      data.id,
      data.draftId,
      data.userId,
      data.dto,
    );
  }
}
