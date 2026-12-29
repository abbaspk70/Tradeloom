import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { HealthController, PrismaModule } from '@app/shared';
import { AlertWorkerService } from './alert-worker.service';
import { EmailController } from './email.controller';
import { EmailLogService } from './email-log.service';
import { EmailTemplateController } from './email-template.controller';
import { EmailTemplateService } from './email-template.service';
import { EmailWorkerService } from './email-worker.service';
import { ShopService } from './shop.service';
import { SmtpSender } from './smtp-sender.service';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env', '.env.local'],
    }),
    PrismaModule,
  ],
  controllers: [HealthController, EmailController, EmailTemplateController],
  providers: [
    AlertWorkerService,
    EmailLogService,
    EmailTemplateService,
    EmailWorkerService,
    ShopService,
    SmtpSender,
  ],
})
export class NotificationModule {}
