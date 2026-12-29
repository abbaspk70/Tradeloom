import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { MicroserviceOptions, Transport } from '@nestjs/microservices';
import { ChatModule } from './chat.module';
import {
  CorrelationInterceptor,
  CorrelationLogger,
  RpcExceptionsFilter,
} from '@app/shared';

async function bootstrap() {
  const app = await NestFactory.createMicroservice<MicroserviceOptions>(
    ChatModule,
    {
      logger: new CorrelationLogger(),
      transport: Transport.TCP,
      options: {
        host: process.env.CHAT_SERVICE_HOST || 'localhost',
        port: parseInt(process.env.CHAT_SERVICE_PORT || '4009', 10),
      },
    },
  );

  // Send HttpExceptions/Prisma errors to the gateway with their status (not a generic 500)
  app.useGlobalFilters(new RpcExceptionsFilter('chat-service'));
  // Restores the caller's correlation id around every handler
  app.useGlobalInterceptors(new CorrelationInterceptor());

  await app.listen();
  new Logger('Bootstrap').log(
    'Chat Service is running on port',
    process.env.CHAT_SERVICE_PORT || 4009,
  );
}

void bootstrap();
