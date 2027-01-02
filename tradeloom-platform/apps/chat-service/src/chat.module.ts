import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { EmailOutboxModule, HealthController, PrismaModule } from '@app/shared';
import { ChatController } from './chat.controller';
import { ChatDraftController } from './drafts/chat-draft.controller';
import { ChatDraftService } from './drafts/chat-draft.service';
import { ChatKeyService } from './chat-key.service';
import { ChatQuestionService } from './knowledge/chat-question.service';
import { ChatSimpleServices } from './knowledge/chat-simple-services';
import { ChatWebPages } from './knowledge/chat-web-pages';
import { ChatPriceLists } from './knowledge/chat-price-lists';
import { ChatDemoController } from './demo/chat-demo.controller';
import { ChatDemoLinkService } from './demo/chat-demo-link.service';
import { ChatDemoService } from './demo/chat-demo.service';
import { ChatPageQueue } from './knowledge/chat-page-queue';
import { ChatPagesWorker } from './knowledge/chat-pages.worker';
import { ChatSettingsService } from './chat-settings.service';
import { ChatIndexService } from './knowledge/chat-index.service';
import { ChatIndexWorker } from './knowledge/chat-index.worker';
import { ChatAnswerService } from './answers/chat-answer.service';
import { ProductSearch } from './answers/product-search';
import { ChatFeedbackService } from './widget/chat-feedback.service';
import { ChatReplyService } from './answers/chat-reply.service';
import { ChatRetentionWorker } from './answers/chat-retention.worker';
import { ClaudeClient } from './answers/claude-client';
import { KnowledgeSearch } from './answers/knowledge-search';
import { ChatLeadService } from './leads/chat-lead.service';
import { ChatConversationService } from './conversations/chat-conversation.service';
import { ChatStatisticsService } from './usage/chat-statistics.service';
import { ChatUsageAlerts } from './usage/chat-usage-alerts.service';
import { ChatWeeklySummary } from './usage/chat-weekly-summary.worker';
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
  controllers: [
    HealthController,
    ChatController,
    ChatDraftController,
    ChatDemoController,
  ],
  providers: [
    ChatSettingsService,
    ChatKeyService,
    ChatIndexService,
    ChatIndexWorker,
    ChatReplyService,
    ChatFeedbackService,
    ChatAnswerService,
    ProductSearch,
    ChatRetentionWorker,
    ClaudeClient,
    KnowledgeSearch,
    WidgetAccessService,
    ChatLeadService,
    ChatQuestionService,
    ChatDraftService,
    ChatSimpleServices,
    ChatWebPages,
    ChatPriceLists,
    ChatDemoService,
    ChatDemoLinkService,
    ChatPageQueue,
    ChatPagesWorker,
    ChatConversationService,
    ChatStatisticsService,
    ChatUsageAlerts,
    ChatWeeklySummary,
  ],
})
export class ChatModule {}
