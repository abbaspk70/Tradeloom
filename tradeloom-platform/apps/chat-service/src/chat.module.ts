import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { EmailOutboxModule, HealthController, PrismaModule } from '@app/shared';
import { ChatController } from './chat.controller';
import { ChatKeyService } from './chat-key.service';
import { ChatSettingsService } from './chat-settings.service';
import { ChatIndexService } from './knowledge/chat-index.service';
import { ChatIndexWorker } from './knowledge/chat-index.worker';
import { ChatReplyService } from './answers/chat-reply.service';
import { ChatRetentionWorker } from './answers/chat-retention.worker';
import { ClaudeClient } from './answers/claude-client';
import { KnowledgeSearch } from './answers/knowledge-search';
import { ChatLeadService } from './widget/chat-lead.service';
import { WidgetAccessService } from './widget/widget-access.service';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env', '.env.local'],
    }),
    PrismaModule,
    EmailOutboxModule,
  ],
  controllers: [HealthController, ChatController],
  providers: [
    ChatSettingsService,
    ChatKeyService,
    ChatIndexService,
    ChatIndexWorker,
    ChatReplyService,
    ChatRetentionWorker,
    ClaudeClient,
    KnowledgeSearch,
    WidgetAccessService,
    ChatLeadService,
  ],
})
export class ChatModule {}
