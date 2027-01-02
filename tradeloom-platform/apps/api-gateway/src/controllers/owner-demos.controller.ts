import {
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Logger,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
} from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import {
  ChatTryMessageSchema,
  CreateDemoSchema,
  DemoSuggestionsSchema,
  HandOverDemoSchema,
  ImportChatSimpleServicesSchema,
  MESSAGE_PATTERNS,
  SERVICES,
  UserRole,
  getErrorMessage,
  sendMessage,
} from '@app/shared';
import type {
  AuthenticatedUser,
  ChatTryMessageDto,
  CreateDemoDto,
  CreatedDemo,
  DemoSiteRead,
  DemoSuggestionsDto,
  HandOverDemoDto,
  ImportChatSimpleServicesDto,
} from '@app/shared';
import { CurrentUser } from '../decorators/current-user.decorator';
import { Roles } from '../decorators/roles.decorator';
import { ZodBody } from '../decorators/zod.decorator';

/**
 * Demo shops (docs/design/go-to-market.md → M3), the owner area's: auth-service makes,
 * lists and hands them over, chat-service reads their website and answers Try it, and
 * tenant-service deletes them. Every route names a demo; the services refuse a shop that
 * is not one (404), so these routes never reach a real shop.
 */
@Controller('owner/demos')
@Roles(UserRole.SUPER_ADMIN)
export class OwnerDemosController {
  private readonly logger = new Logger(OwnerDemosController.name);

  constructor(
    @Inject(SERVICES.AUTH) private readonly authClient: ClientProxy,
    @Inject(SERVICES.CHAT) private readonly chatClient: ClientProxy,
    @Inject(SERVICES.TENANT) private readonly tenantClient: ClientProxy,
  ) {}

  @Get()
  async list() {
    return sendMessage(this.authClient, MESSAGE_PATTERNS.DEMO_LIST, {});
  }

  /** Makes the demo, then reads its website; a failed read leaves the demo (Read again) */
  @Post()
  async create(
    @ZodBody(CreateDemoSchema) dto: CreateDemoDto,
  ): Promise<CreatedDemo> {
    const demo = await sendMessage(
      this.authClient,
      MESSAGE_PATTERNS.DEMO_CREATE,
      dto,
    );
    let site: DemoSiteRead | null = null;
    try {
      site = await sendMessage(
        this.chatClient,
        MESSAGE_PATTERNS.CHAT_DEMO_READ_SITE,
        { tenantId: demo.tenantId },
      );
    } catch (error) {
      this.logger.warn({
        event: 'demo_site_read_failed',
        tenantId: demo.tenantId,
        error: getErrorMessage(error),
      });
    }
    return { demo, site };
  }

  @Post(':tenantId/read-site')
  @HttpCode(HttpStatus.OK)
  async readSite(@Param('tenantId', ParseUUIDPipe) tenantId: string) {
    return sendMessage(this.chatClient, MESSAGE_PATTERNS.CHAT_DEMO_READ_SITE, {
      tenantId,
    });
  }

  @Get(':tenantId/pages')
  async pages(@Param('tenantId', ParseUUIDPipe) tenantId: string) {
    return sendMessage(this.chatClient, MESSAGE_PATTERNS.CHAT_DEMO_PAGES, {
      tenantId,
    });
  }

  /** The demo's Try it (counted in its Demo plan's messages) */
  @Post(':tenantId/try')
  @HttpCode(HttpStatus.OK)
  async tryMessage(
    @Param('tenantId', ParseUUIDPipe) tenantId: string,
    @ZodBody(ChatTryMessageSchema) dto: ChatTryMessageDto,
  ) {
    return sendMessage(this.chatClient, MESSAGE_PATTERNS.CHAT_DEMO_TRY, {
      tenantId,
      conversationId: dto.conversationId,
      message: dto.message,
    });
  }

  /** The demo's own services and prices, for prices its website does not show in its pages */
  @Get(':tenantId/services')
  async services(@Param('tenantId', ParseUUIDPipe) tenantId: string) {
    return sendMessage(this.chatClient, MESSAGE_PATTERNS.CHAT_DEMO_SERVICES, {
      tenantId,
    });
  }

  /** A CSV file's services, as a chat-only shop's import (dryRun first) */
  @Post(':tenantId/services/import')
  @HttpCode(HttpStatus.OK)
  async importServices(
    @Param('tenantId', ParseUUIDPipe) tenantId: string,
    @ZodBody(ImportChatSimpleServicesSchema) dto: ImportChatSimpleServicesDto,
  ) {
    return sendMessage(
      this.chatClient,
      MESSAGE_PATTERNS.CHAT_DEMO_SERVICE_IMPORT,
      { tenantId, dto },
    );
  }

  /** The demo's link (go-to-market.md → M3b): a new secret, shown once; an earlier link stops */
  @Post(':tenantId/link')
  @HttpCode(HttpStatus.OK)
  async makeLink(@Param('tenantId', ParseUUIDPipe) tenantId: string) {
    return sendMessage(this.chatClient, MESSAGE_PATTERNS.CHAT_DEMO_LINK_MAKE, {
      tenantId,
    });
  }

  @Delete(':tenantId/link')
  async linkOff(@Param('tenantId', ParseUUIDPipe) tenantId: string) {
    return sendMessage(this.chatClient, MESSAGE_PATTERNS.CHAT_DEMO_LINK_OFF, {
      tenantId,
    });
  }

  /** The link's state, the requests from it and what was asked through it */
  @Get(':tenantId/link')
  async linkState(@Param('tenantId', ParseUUIDPipe) tenantId: string) {
    return sendMessage(this.chatClient, MESSAGE_PATTERNS.CHAT_DEMO_LINK_STATE, {
      tenantId,
    });
  }

  /** The questions offered under the greeting on the demo's page */
  @Put(':tenantId/suggestions')
  async suggestions(
    @Param('tenantId', ParseUUIDPipe) tenantId: string,
    @ZodBody(DemoSuggestionsSchema) dto: DemoSuggestionsDto,
  ) {
    return sendMessage(
      this.chatClient,
      MESSAGE_PATTERNS.CHAT_DEMO_SUGGESTIONS,
      {
        tenantId,
        suggestions: dto.suggestions,
      },
    );
  }

  @Post(':tenantId/hand-over')
  @HttpCode(HttpStatus.OK)
  async handOver(
    @CurrentUser() user: AuthenticatedUser,
    @Param('tenantId', ParseUUIDPipe) tenantId: string,
    @ZodBody(HandOverDemoSchema) dto: HandOverDemoDto,
  ) {
    return sendMessage(this.authClient, MESSAGE_PATTERNS.DEMO_HAND_OVER, {
      tenantId,
      operatorId: user.userId,
      dto,
    });
  }

  /** Keeps the demo 30 days from today (a demo whose link waits to be sent) */
  @Post(':tenantId/extend')
  @HttpCode(HttpStatus.OK)
  async extend(@Param('tenantId', ParseUUIDPipe) tenantId: string) {
    return sendMessage(this.authClient, MESSAGE_PATTERNS.DEMO_EXTEND, {
      tenantId,
    });
  }

  @Delete(':tenantId')
  async delete(@Param('tenantId', ParseUUIDPipe) tenantId: string) {
    return sendMessage(this.tenantClient, MESSAGE_PATTERNS.DEMO_DELETE, {
      tenantId,
    });
  }
}
