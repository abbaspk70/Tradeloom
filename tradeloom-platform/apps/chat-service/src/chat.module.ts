import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { HealthController, PrismaModule } from '@app/shared';
import { ChatController } from './chat.controller';
import { ChatKeyService } from './chat-key.service';
import { ChatSettingsService } from './chat-settings.service';
import { ChatIndexService } from './knowledge/chat-index.service';
import { ChatIndexWorker } from './knowledge/chat-index.worker';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env', '.env.local'],
    }),
    PrismaModule,
  ],
  controllers: [HealthController, ChatController],
  providers: [
    ChatSettingsService,
    ChatKeyService,
    ChatIndexService,
    ChatIndexWorker,
  ],
})
export class ChatModule {}
