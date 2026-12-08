import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Post,
} from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import { z } from 'zod';
import {
  EmailListQuerySchema,
  MESSAGE_PATTERNS,
  SERVICES,
  sendMessage,
} from '@app/shared';
import type { AuthenticatedUser, EmailListQuery } from '@app/shared';
import { CurrentUser } from '../decorators/current-user.decorator';
import { ZodParam, ZodQuery } from '../decorators/zod.decorator';

// The emails sent about a record, and "Send again" (notification-service,
// docs/design/emails.md). Both are scoped to the caller's tenant there.
@Controller('emails')
export class EmailController {
  constructor(
    @Inject(SERVICES.NOTIFICATION)
    private readonly notificationClient: ClientProxy,
  ) {}

  @Get()
  async listFor(
    @CurrentUser() user: AuthenticatedUser,
    @ZodQuery(EmailListQuerySchema) query: EmailListQuery,
  ) {
    return sendMessage(
      this.notificationClient,
      MESSAGE_PATTERNS.EMAIL_LIST_FOR,
      { tenantId: user.tenantId, ...query },
    );
  }

  @Post(':id/retry')
  @HttpCode(HttpStatus.OK)
  async retry(
    @CurrentUser() user: AuthenticatedUser,
    @ZodParam('id', z.guid()) id: string,
  ) {
    return sendMessage(this.notificationClient, MESSAGE_PATTERNS.EMAIL_RETRY, {
      tenantId: user.tenantId,
      id,
    });
  }
}
