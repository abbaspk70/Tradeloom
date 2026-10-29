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
  CreateMappingSetSchema,
  MESSAGE_PATTERNS,
  MappingSetByProviderQuerySchema,
  ProviderQuerySchema,
  ProviderSchema,
  SERVICES,
  UpdateMappingSetSchema,
  sendMessage,
} from '@app/shared';
import type {
  CreateMappingSetDto,
  MappingSetByProviderQuery,
  Provider,
  ProviderQuery,
  UpdateMappingSetDto,
} from '@app/shared';
import { ZodBody, ZodParam, ZodQuery } from '../decorators/zod.decorator';

@Controller('integrations/mapping-sets')
@UseGuards(JwtAuthGuard, TenantGuard)
export class MappingSetController {
  constructor(
    @Inject(SERVICES.INTEGRATION)
    private readonly integrationClient: ClientProxy,
  ) {}

  @Post()
  create(
    @TenantId() tenantId: string,
    @ZodBody(CreateMappingSetSchema) data: CreateMappingSetDto,
  ) {
    return sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.MAPPING_SET_CREATE,
      {
        tenantId,
        data,
      },
    );
  }

  @Get()
  findAll(
    @TenantId() tenantId: string,
    @ZodQuery(ProviderQuerySchema) query: ProviderQuery,
  ) {
    return sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.MAPPING_SET_FIND_ALL,
      {
        tenantId,
        ...query,
      },
    );
  }

  @Get(':id')
  findOne(@TenantId() tenantId: string, @Param('id') id: string) {
    return sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.MAPPING_SET_FIND_ONE,
      {
        tenantId,
        id,
      },
    );
  }

  @Get('by-provider/:provider')
  findByProvider(
    @TenantId() tenantId: string,
    @ZodParam('provider', ProviderSchema) provider: Provider,
    @ZodQuery(MappingSetByProviderQuerySchema) query: MappingSetByProviderQuery,
  ) {
    return sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.MAPPING_SET_FIND_BY_PROVIDER,
      {
        tenantId,
        provider,
        ...query,
      },
    );
  }

  @Put(':id')
  update(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @ZodBody(UpdateMappingSetSchema) data: UpdateMappingSetDto,
  ) {
    return sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.MAPPING_SET_UPDATE,
      {
        tenantId,
        id,
        data,
      },
    );
  }

  @Delete(':id')
  delete(@TenantId() tenantId: string, @Param('id') id: string) {
    return sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.MAPPING_SET_DELETE,
      {
        tenantId,
        id,
      },
    );
  }
}
