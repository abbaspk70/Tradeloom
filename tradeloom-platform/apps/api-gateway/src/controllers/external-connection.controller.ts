import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Param,
  UseGuards,
  Inject,
} from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';

import { JwtAuthGuard, TenantGuard } from '../guards';
import { TenantId } from '../decorators/tenant.decorator';
import {
  CreateExternalConnectionSchema,
  MESSAGE_PATTERNS,
  SERVICES,
  UpdateExternalConnectionSchema,
  sendMessage,
} from '@app/shared';
import type {
  CreateExternalConnectionDto,
  UpdateExternalConnectionDto,
} from '@app/shared';
import { ZodBody } from '../decorators/zod.decorator';
import { ADMIN_ROLES, Roles } from '../decorators/roles.decorator';
import { RequiresFeature } from '../decorators/requires-feature.decorator';

// Integrations are admin-only (docs/design/team-members.md): one wrong mapping or sync
// changes the live store
@Roles(...ADMIN_ROLES)
@RequiresFeature('store_sync')
@Controller('integrations/connections')
@UseGuards(JwtAuthGuard, TenantGuard)
export class ExternalConnectionController {
  constructor(
    @Inject(SERVICES.INTEGRATION)
    private readonly integrationClient: ClientProxy,
  ) {}

  @Post()
  create(
    @TenantId() tenantId: string,
    @ZodBody(CreateExternalConnectionSchema) dto: CreateExternalConnectionDto,
  ) {
    return sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.EXTERNAL_CONNECTION_CREATE,
      {
        tenantId,
        dto,
      },
    );
  }

  @Get()
  findAll(@TenantId() tenantId: string) {
    return sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.EXTERNAL_CONNECTION_FIND_ALL,
      { tenantId },
    );
  }

  @Get(':id')
  findOne(@TenantId() tenantId: string, @Param('id') id: string) {
    return sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.EXTERNAL_CONNECTION_FIND_ONE,
      { tenantId, id },
    );
  }

  @Put(':id')
  update(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @ZodBody(UpdateExternalConnectionSchema) dto: UpdateExternalConnectionDto,
  ) {
    return sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.EXTERNAL_CONNECTION_UPDATE,
      {
        tenantId,
        id,
        dto,
      },
    );
  }

  @Delete(':id')
  delete(@TenantId() tenantId: string, @Param('id') id: string) {
    return sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.EXTERNAL_CONNECTION_DELETE,
      {
        tenantId,
        id,
      },
    );
  }
}
