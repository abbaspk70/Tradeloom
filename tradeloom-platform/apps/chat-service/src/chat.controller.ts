import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { MESSAGE_PATTERNS } from '@app/shared';
import type { MessagePayload } from '@app/shared';
import { ChatKeyService } from './chat-key.service';
import { ChatSettingsService } from './chat-settings.service';

// The shop's chat settings and keys (admins with feature `chat`, at the gateway)
@Controller()
export class ChatController {
  constructor(
    private readonly settings: ChatSettingsService,
    private readonly keys: ChatKeyService,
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
}
