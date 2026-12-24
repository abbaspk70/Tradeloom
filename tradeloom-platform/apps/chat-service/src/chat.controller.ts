import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { MESSAGE_PATTERNS } from '@app/shared';
import type { MessagePayload } from '@app/shared';
import { ChatKeyService } from './chat-key.service';
import { ChatSettingsService } from './chat-settings.service';
import { ChatIndexService } from './knowledge/chat-index.service';
import { ChatIndexWorker } from './knowledge/chat-index.worker';
import { ChatReplyService } from './answers/chat-reply.service';

// The shop's chat settings, keys and knowledge copy (admins with feature `chat`, at the gateway)
@Controller()
export class ChatController {
  constructor(
    private readonly settings: ChatSettingsService,
    private readonly keys: ChatKeyService,
    private readonly knowledge: ChatIndexService,
    private readonly indexWorker: ChatIndexWorker,
    private readonly replies: ChatReplyService,
  ) {}

  @MessagePattern(MESSAGE_PATTERNS.CHAT_SETTINGS_GET)
  getSettings(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.CHAT_SETTINGS_GET>,
  ) {
    return this.settings.get(data.tenantId);
  }

  @MessagePattern(MESSAGE_PATTERNS.CHAT_SETTINGS_SAVE)
  saveSettings(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.CHAT_SETTINGS_SAVE>,
  ) {
    return this.settings.save(data.tenantId, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.CHAT_KEY_LIST)
  listKeys(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.CHAT_KEY_LIST>,
  ) {
    return this.keys.list(data.tenantId);
  }

  @MessagePattern(MESSAGE_PATTERNS.CHAT_KEY_CREATE)
  createKey(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.CHAT_KEY_CREATE>,
  ) {
    return this.keys.create(data.tenantId);
  }

  @MessagePattern(MESSAGE_PATTERNS.CHAT_KEY_REVOKE)
  revokeKey(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.CHAT_KEY_REVOKE>,
  ) {
    return this.keys.revoke(data.tenantId, data.id);
  }

  @MessagePattern(MESSAGE_PATTERNS.CHAT_KNOWLEDGE_SUMMARY)
  knowledgeSummary(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.CHAT_KNOWLEDGE_SUMMARY>,
  ) {
    return this.knowledge.summary(data.tenantId);
  }

  @MessagePattern(MESSAGE_PATTERNS.CHAT_KNOWLEDGE_REBUILD)
  rebuildKnowledge(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.CHAT_KNOWLEDGE_REBUILD>,
  ) {
    return this.indexWorker.requestRebuild(data.tenantId);
  }

  @MessagePattern(MESSAGE_PATTERNS.CHAT_REPLY)
  reply(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.CHAT_REPLY>,
  ) {
    return this.replies.reply(data.tenantId, data);
  }

  @MessagePattern(MESSAGE_PATTERNS.CHAT_USAGE)
  usage(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.CHAT_USAGE>,
  ) {
    return this.replies.usage(data.tenantId);
  }
}
