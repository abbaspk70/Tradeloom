import {
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Post,
  Put,
} from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import {
  EmailKindSchema,
  MESSAGE_PATTERNS,
  SERVICES,
  SaveEmailTemplateSchema,
  UserRole,
  sendMessage,
} from '@app/shared';
import type {
  AuthenticatedUser,
  EmailKind,
  SaveEmailTemplateDto,
} from '@app/shared';
import { CurrentUser } from '../decorators/current-user.decorator';
import { Roles } from '../decorators/roles.decorator';
import { ZodBody, ZodParam } from '../decorators/zod.decorator';

// The shop's texts of its emails (Settings → Emails, notification-service,
// docs/design/emails.md). Everyone reads and previews; admins change them.
@Controller('email-templates')
export class EmailTemplateController {
  constructor(
    @Inject(SERVICES.NOTIFICATION)
    private readonly notificationClient: ClientProxy,
  ) {}

  @Get()
  async list(@CurrentUser() user: AuthenticatedUser) {
    return sendMessage(
      this.notificationClient,
      MESSAGE_PATTERNS.EMAIL_TEMPLATE_LIST,
      { tenantId: user.tenantId },
    );
  }

  @Put(':kind')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN)
  async save(
    @CurrentUser() user: AuthenticatedUser,
    @ZodParam('kind', EmailKindSchema) kind: EmailKind,
    @ZodBody(SaveEmailTemplateSchema) dto: SaveEmailTemplateDto,
  ) {
    return sendMessage(
      this.notificationClient,
      MESSAGE_PATTERNS.EMAIL_TEMPLATE_SAVE,
      { tenantId: user.tenantId, kind, dto },
    );
  }

  // "Reset to default"
  @Delete(':kind')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN)
  async reset(
    @CurrentUser() user: AuthenticatedUser,
    @ZodParam('kind', EmailKindSchema) kind: EmailKind,
  ) {
    return sendMessage(
      this.notificationClient,
      MESSAGE_PATTERNS.EMAIL_TEMPLATE_RESET,
      { tenantId: user.tenantId, kind },
    );
  }

  // An unsaved text as it would be sent, with example data
  @Post(':kind/preview')
  @HttpCode(HttpStatus.OK)
  async preview(
    @CurrentUser() user: AuthenticatedUser,
    @ZodParam('kind', EmailKindSchema) kind: EmailKind,
    @ZodBody(SaveEmailTemplateSchema) dto: SaveEmailTemplateDto,
  ) {
    return sendMessage(
      this.notificationClient,
      MESSAGE_PATTERNS.EMAIL_TEMPLATE_PREVIEW,
      { tenantId: user.tenantId, kind, dto },
    );
  }
}
