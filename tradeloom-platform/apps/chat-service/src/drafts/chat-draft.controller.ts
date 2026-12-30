import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { MESSAGE_PATTERNS } from '@app/shared';
import type { MessagePayload } from '@app/shared';
import { ChatDraftService } from './chat-draft.service';

@Controller()
export class ChatDraftController {
  constructor(private readonly chatDrafts: ChatDraftService) {}

  @MessagePattern(MESSAGE_PATTERNS.CHAT_DRAFTS_CREATE)
  create(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.CHAT_DRAFTS_CREATE>,
  ) {
    return this.chatDrafts.create(
      data.tenantId,
      { userId: data.userId, apiTokenId: data.apiTokenId },
      data.dto,
    );
  }

  @MessagePattern(MESSAGE_PATTERNS.CHAT_CHANGE_SET_FIND_ALL)
  findAll(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.CHAT_CHANGE_SET_FIND_ALL>,
  ) {
    const { tenantId, ...query } = data;
    return this.chatDrafts.findPage(tenantId, query);
  }

  @MessagePattern(MESSAGE_PATTERNS.CHAT_CHANGE_SET_FIND_ONE)
  findOne(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.CHAT_CHANGE_SET_FIND_ONE>,
  ) {
    return this.chatDrafts.findOne(data.tenantId, data.id);
  }

  @MessagePattern(MESSAGE_PATTERNS.CHAT_CHANGE_SET_APPROVE)
  approve(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.CHAT_CHANGE_SET_APPROVE>,
  ) {
    return this.chatDrafts.approve(
      data.tenantId,
      data.id,
      data.userId,
      data.dto,
    );
  }

  @MessagePattern(MESSAGE_PATTERNS.CHAT_CHANGE_SET_REJECT)
  reject(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.CHAT_CHANGE_SET_REJECT>,
  ) {
    return this.chatDrafts.reject(data.tenantId, data.id, data.userId);
  }
}
